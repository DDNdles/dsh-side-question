import crypto from 'node:crypto';
import type { Context } from '@deepseek-ai/cordis';
import {
  BlockAssembler,
  createAssistantMessage,
  createUserMessage,
  type GenerateOptions,
  type LlmRuntime,
  type RequestMessage,
} from '@deepseek-ai/dsh-llm';
import type { SessionEvent, SessionId, SessionStore } from '@deepseek-ai/dsh-session';
import { buildSideQuestionPrompt } from '../core/prompt.js';
import type {
  CancelSideQuestionInput,
  CancelSideQuestionResult,
  PollSideQuestionInput,
  PollSideQuestionResult,
  StartSideQuestionInput,
  StartSideQuestionResult,
} from '../core/types.js';
import {
  appendTurnToRing,
  extractAssistantText,
  extractUserText,
  queryRecentTurns,
  selectLocalAnchor,
  type RecordedTurn,
  type SessionQuery,
  type SideQuestionSession,
} from './session.js';

declare module '@deepseek-ai/dsh-llm/types' {
  interface LlmRequestPurposeMap {
    'side-question': true;
  }
}

export const STREAM_TIMEOUT_MS = 60_000;
export const POLL_WAIT_MS = 120;
const COMPLETED_TTL_MS = 5 * 60_000;
const MAX_REQUESTS = 32;

type HostContext = Pick<Context, 'get'> & { logger?: Pick<Context['logger'], 'warn'> };
type Llm = Pick<LlmRuntime, 'stream'>;
type Route = { provider: string; model: string };

interface ActiveStream {
  readonly requestId: string;
  readonly sessionId: string;
  readonly model: string;
  readonly abort: AbortController;
  text: string;
  done: boolean;
  aborted: boolean;
  error?: string;
  completedAt?: number;
  readonly waiters: Set<() => void>;
}

function notifyWaiters(stream: ActiveStream): void {
  for (const wake of stream.waiters) wake();
  stream.waiters.clear();
}

export class SideQuestionService {
  private readonly activeTurns = new Map<string, RecordedTurn>();
  private readonly turnRings = new Map<string, RecordedTurn[]>();
  private readonly streams = new Map<string, ActiveStream>();
  private disposed = false;

  constructor(private readonly ctx: HostContext) {}

  dispose(): void {
    this.disposed = true;
    for (const stream of this.streams.values()) {
      stream.abort.abort();
      stream.done = true;
      stream.aborted = true;
      notifyWaiters(stream);
    }
    this.streams.clear();
    this.activeTurns.clear();
    this.turnRings.clear();
  }

  onSessionDisposed(session: SideQuestionSession): void {
    this.activeTurns.delete(session.id);
    this.turnRings.delete(session.id);
    for (const stream of this.streams.values()) {
      if (stream.sessionId === session.id && !stream.done) {
        stream.abort.abort();
      }
    }
  }

  onSessionEvent(session: SideQuestionSession, event: SessionEvent): void {
    if (this.disposed) return;
    if (event.type === 'turn/start') {
      this.activeTurns.set(session.id, { turn: event.data.turn, userText: '', assistantText: '' });
      return;
    }
    const active = this.activeTurns.get(session.id);
    if (!active) return;

    if (event.type === 'user/message') {
      const text = extractUserText(event);
      if (text) active.userText = text;
      return;
    }
    if (event.type === 'assistant/message' && event.data.turn === active.turn) {
      const text = extractAssistantText(event);
      if (text) {
        active.assistantText = text;
        this.turnRings.set(session.id, appendTurnToRing(this.turnRings.get(session.id) ?? [], { ...active }));
      }
      return;
    }
    if (event.type === 'turn/end' && event.data.turn === active.turn) {
      this.activeTurns.delete(session.id);
      if (active.userText || active.assistantText) {
        this.turnRings.set(session.id, appendTurnToRing(this.turnRings.get(session.id) ?? [], { ...active }));
      }
    }
  }

  async start(input: StartSideQuestionInput): Promise<StartSideQuestionResult> {
    if (this.disposed) throw new Error('Side question service has been disposed.');
    const question = input.question.trim();
    if (!question) throw new Error('A side question prompt is required.');

    const llm = this.ctx.get('llm') as Llm | undefined;
    if (!llm?.stream) throw new Error('LLM runtime is unavailable.');

    const live = this.liveSession(input.sessionId);
    const route = this.resolveRoute(live);
    const abort = new AbortController();

    let turns = this.turnRings.get(input.sessionId) ?? [];
    if (turns.length === 0 && input.sessionId) {
      const query = this.ctx.get('sessionQuery') as SessionQuery | undefined;
      turns = await queryRecentTurns(query, input.sessionId, abort.signal).catch(() => []);
      if (turns.length > 0) {
        this.turnRings.set(input.sessionId, turns);
      }
    }

    const anchor = selectLocalAnchor(turns, input.quote, input.sourceExcerpt);
    const prompt = buildSideQuestionPrompt({
      question,
      quote: input.quote,
      anchor,
      history: input.history,
    });

    this.pruneStreams();
    const requestId = crypto.randomUUID();
    const streamState: ActiveStream = {
      requestId,
      sessionId: input.sessionId,
      model: route.model,
      abort,
      text: '',
      done: false,
      aborted: false,
      waiters: new Set(),
    };
    this.streams.set(requestId, streamState);

    const messages: RequestMessage[] = prompt.messages.map((item) => (
      item.role === 'assistant'
        ? createAssistantMessage({
            content: item.content,
            source: { provider: route.provider, model: route.model },
          })
        : createUserMessage({
            content: item.content,
            source: { kind: 'user' },
          })
    ));

    void this.runStream(llm, streamState, {
      ...route,
      system: prompt.system,
      messages,
      temperature: 0.3,
      maxTokens: 2048,
      purpose: 'side-question',
      sessionId: input.sessionId as SessionId,
    });

    return { requestId, model: route.model };
  }

  async poll(input: PollSideQuestionInput): Promise<PollSideQuestionResult> {
    const stream = this.streams.get(input.requestId);
    if (!stream) {
      return {
        requestId: input.requestId,
        delta: '',
        offset: Math.max(0, input.offset),
        done: true,
        error: 'Side question request not found or expired.',
      };
    }

    const offset = Math.max(0, Math.min(input.offset, stream.text.length));
    if (stream.text.length <= offset && !stream.done) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          stream.waiters.delete(wake);
          resolve();
        }, POLL_WAIT_MS);
        const wake = () => {
          clearTimeout(timer);
          resolve();
        };
        stream.waiters.add(wake);
      });
    }

    const delta = stream.text.slice(offset);
    return {
      requestId: stream.requestId,
      delta,
      offset: stream.text.length,
      done: stream.done,
      ...(stream.aborted ? { aborted: true } : {}),
      ...(stream.error ? { error: stream.error } : {}),
      model: stream.model,
    };
  }

  cancel(input: CancelSideQuestionInput): CancelSideQuestionResult {
    const stream = this.streams.get(input.requestId);
    if (!stream) return { requestId: input.requestId, cancelled: false };
    if (!stream.done) {
      stream.aborted = true;
      stream.abort.abort();
      notifyWaiters(stream);
      return { requestId: input.requestId, cancelled: true };
    }
    return { requestId: input.requestId, cancelled: false };
  }

  private async runStream(llm: Llm, state: ActiveStream, options: GenerateOptions): Promise<void> {
    const timeout = new AbortController();
    const signal = AbortSignal.any([state.abort.signal, timeout.signal]);
    const timer = setTimeout(() => timeout.abort(new Error('Side question timed out.')), STREAM_TIMEOUT_MS);

    try {
      const assembler = new BlockAssembler();
      for await (const chunk of llm.stream({ ...options, signal })) {
        signal.throwIfAborted();
        assembler.push(chunk);
        const assembled = assembler
          .blocks()
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join('\n');
        if (assembled.length > state.text.length) {
          state.text = assembled;
          notifyWaiters(state);
        }
      }
      const finish = assembler.finish;
      if (finish.kind === 'error') {
        state.error = finish.failure?.message ?? 'Side question model stream failed.';
      } else if (finish.kind === 'aborted') {
        state.aborted = true;
      }
    } catch (error) {
      if (state.abort.signal.aborted) {
        state.aborted = true;
      } else if (timeout.signal.aborted) {
        state.error = 'Side question request timed out.';
      } else {
        state.error = error instanceof Error ? error.message : 'Side question request failed.';
      }
    } finally {
      clearTimeout(timer);
      state.done = true;
      state.completedAt = Date.now();
      notifyWaiters(state);
    }
  }

  private liveSession(sessionId: string): SideQuestionSession | undefined {
    const sessions = this.ctx.get('sessions') as Pick<SessionStore, 'get'> | undefined;
    return sessions?.get?.(sessionId as SessionId);
  }

  private resolveRoute(session?: SideQuestionSession): Route {
    const active = session?.requestHeader?.()?.config;
    const agents = session && !active
      ? this.ctx.get('agents') as { get(id: SessionId): { options?: Partial<Route> } | undefined } | undefined
      : undefined;
    const current = active ?? (session && agents?.get(session.id)?.options);
    const defaults = this.ctx.get('agentDefaultModel') as { currentSelection(): Route } | undefined;
    const selected = current?.provider && current.model ? current : defaults?.currentSelection();
    if (!selected?.provider || !selected.model) {
      throw new Error('No model route is available for side questions.');
    }
    return { provider: selected.provider, model: selected.model };
  }

  private pruneStreams(): void {
    const now = Date.now();
    for (const [id, stream] of this.streams) {
      if (stream.done && stream.completedAt && now - stream.completedAt > COMPLETED_TTL_MS) {
        this.streams.delete(id);
      }
    }
    while (this.streams.size >= MAX_REQUESTS) {
      const oldest = [...this.streams.values()].find((item) => item.done);
      if (!oldest) break;
      this.streams.delete(oldest.requestId);
    }
  }
}
