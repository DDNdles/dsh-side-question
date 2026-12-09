import type { Context } from '@deepseek-ai/cordis';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import {
  buildSideQuestionSystemSection,
  MAX_ANCHORS_PER_SESSION,
} from '../core/prompt.js';
import type {
  AttachSideContextInput,
  AttachSideContextResult,
  LocalAnchor,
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

interface SessionTurnState {
  turns: RecordedTurn[];
  current?: RecordedTurn;
}

interface SideContextRecord {
  readonly sideSessionId: string;
  readonly parentSessionId: string;
  anchors: LocalAnchor[];
  inheritedModel: boolean;
  updatedAt: number;
}

interface AgentModelSelection {
  readonly provider: string;
  readonly model: string;
  readonly reasoningEffort?: string;
}

interface AgentLike {
  readonly id?: string;
  readonly session?: { readonly id?: string };
  readonly model?: {
    current?(): AgentModelSelection | undefined;
    select?(selection: AgentModelSelection): void;
  };
}

interface AgentsRegistryLike {
  get?(sessionId: string): AgentLike | undefined;
}

const MAX_CONTEXT_ENTRIES = 64;
const CONTEXT_TTL_MS = 2 * 60 * 60 * 1000;

export class SideQuestionContextService {
  private readonly sessionTurns = new Map<string, SessionTurnState>();
  private readonly sideContexts = new Map<string, SideContextRecord>();

  constructor(private readonly ctx: Context) {}

  onSessionEvent(session: SideQuestionSession, event: SessionEvent): void {
    const id = String(session.id);
    let state = this.sessionTurns.get(id);
    if (!state) {
      state = { turns: [] };
      this.sessionTurns.set(id, state);
    }

    if (event.type === 'turn/start') {
      state.current = { turn: event.data.turn, userText: '', assistantText: '' };
      return;
    }

    if (event.type === 'user/message') {
      const text = extractUserText(event);
      if (text) {
        if (!state.current) {
          state.current = { turn: (state.turns.at(-1)?.turn ?? 0) + 1, userText: text, assistantText: '' };
        } else {
          state.current.userText = text;
        }
      }
      return;
    }

    if (event.type === 'assistant/message') {
      const text = extractAssistantText(event);
      if (text) {
        const turnNo = event.data.turn;
        if (!state.current || state.current.turn !== turnNo) {
          state.current = { turn: turnNo, userText: '', assistantText: text };
        } else {
          state.current.assistantText = text;
        }
        state.turns = appendTurnToRing(state.turns, { ...state.current });
      }
      return;
    }

    if (event.type === 'turn/end' && state.current && state.current.turn === event.data.turn) {
      if (state.current.userText || state.current.assistantText) {
        state.turns = appendTurnToRing(state.turns, { ...state.current });
      }
      state.current = undefined;
    }
  }

  onSessionDisposed(session: SideQuestionSession): void {
    const id = String(session.id);
    this.sessionTurns.delete(id);
    this.sideContexts.delete(id);
  }

  dispose(): void {
    this.sessionTurns.clear();
    this.sideContexts.clear();
  }

  async attachContext(input: AttachSideContextInput, signal?: AbortSignal): Promise<AttachSideContextResult> {
    this.pruneExpired();

    const sideSessionId = input.sideSessionId.trim();
    const parentSessionId = input.parentSessionId.trim();

    let turns = this.sessionTurns.get(parentSessionId)?.turns ?? [];
    if (turns.length === 0 && !input.sourceExcerpt?.trim()) {
      const query = (this.ctx as { get?(name: string): unknown }).get?.('sessionQuery') as SessionQuery | undefined;
      try {
        turns = await queryRecentTurns(query, parentSessionId, signal);
      } catch {
        turns = [];
      }
    }

    const anchor = selectLocalAnchor(turns, input.quote, input.sourceExcerpt);
    let record = this.sideContexts.get(sideSessionId);
    if (!record) {
      record = {
        sideSessionId,
        parentSessionId,
        anchors: [],
        inheritedModel: false,
        updatedAt: Date.now(),
      };
      this.sideContexts.set(sideSessionId, record);
    }

    let attached = false;
    if (anchor) {
      const duplicate = record.anchors.some((existing) => existing.excerpt === anchor.excerpt);
      if (!duplicate) {
        record.anchors = [...record.anchors, anchor].slice(-MAX_ANCHORS_PER_SESSION);
      }
      attached = true;
    }
    record.updatedAt = Date.now();

    let inheritedModel = record.inheritedModel;
    if (!inheritedModel) {
      inheritedModel = this.tryInheritParentModel(parentSessionId, sideSessionId);
      record.inheritedModel = inheritedModel;
    }

    return { attached, inheritedModel };
  }

  renderSystemSection(sessionId: string | undefined): string {
    if (!sessionId) return '';
    this.pruneExpired();
    const record = this.sideContexts.get(sessionId);
    if (!record || record.anchors.length === 0) return '';
    return buildSideQuestionSystemSection(record.anchors);
  }

  private tryInheritParentModel(parentSessionId: string, sideSessionId: string): boolean {
    try {
      const agents = (this.ctx as { get?(name: string): unknown }).get?.('agents') as AgentsRegistryLike | undefined;
      const parentAgent = agents?.get?.(parentSessionId);
      const sideAgent = agents?.get?.(sideSessionId);
      const selection = parentAgent?.model?.current?.();
      if (!selection?.provider || !selection?.model || typeof sideAgent?.model?.select !== 'function') {
        return false;
      }
      sideAgent.model.select(selection);
      return true;
    } catch {
      return false;
    }
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, record] of this.sideContexts) {
      if (now - record.updatedAt > CONTEXT_TTL_MS) {
        this.sideContexts.delete(id);
      }
    }
    if (this.sideContexts.size > MAX_CONTEXT_ENTRIES) {
      const sorted = [...this.sideContexts.values()].sort((a, b) => a.updatedAt - b.updatedAt);
      for (const entry of sorted.slice(0, this.sideContexts.size - MAX_CONTEXT_ENTRIES)) {
        this.sideContexts.delete(entry.sideSessionId);
      }
    }
  }
}
