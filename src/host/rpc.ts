import type { Context } from '@deepseek-ai/cordis';
import { Remote, RemoteError, remoteErrorOf, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type {
  CancelSideQuestionInput,
  PollSideQuestionInput,
  SideQuestionMessage,
  StartSideQuestionInput,
} from '../core/types.js';
import type { SideQuestionService } from './service.js';

declare module '@deepseek-ai/dsh-typert-protocol/types' {
  interface RemoteErrorDetailsMap {
    'side-question/unauthorized': { endpoint: string };
    'side-question/invalid': { endpoint: string };
    'side-question/error': { endpoint: string };
  }
}

type Payload = Record<string, unknown>;

function parseHistory(raw: unknown): SideQuestionMessage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: SideQuestionMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if ((record.role === 'user' || record.role === 'assistant') && typeof record.text === 'string') {
      out.push({
        role: record.role,
        text: record.text,
        ...(typeof record.quote === 'string' && record.quote.trim() ? { quote: record.quote } : {}),
      });
    }
  }
  return out;
}

function parseStart(payload: Payload, endpoint: string): StartSideQuestionInput {
  const { sessionId, question, quote, sourceExcerpt, history } = payload;
  if (typeof sessionId !== 'string' || !sessionId.trim() || typeof question !== 'string' || !question.trim()) {
    throw new RemoteError('side-question/invalid', 'A non-empty sessionId and question are required.', { endpoint });
  }
  return {
    sessionId: sessionId.trim(),
    question,
    quote: typeof quote === 'string' ? quote : undefined,
    sourceExcerpt: typeof sourceExcerpt === 'string' ? sourceExcerpt : undefined,
    history: parseHistory(history),
  };
}

function parsePoll(payload: Payload, endpoint: string): PollSideQuestionInput {
  const { requestId, offset } = payload;
  if (typeof requestId !== 'string' || !requestId.trim() || typeof offset !== 'number' || offset < 0) {
    throw new RemoteError('side-question/invalid', 'A valid requestId and non-negative offset are required.', { endpoint });
  }
  return { requestId: requestId.trim(), offset };
}

function parseCancel(payload: Payload, endpoint: string): CancelSideQuestionInput {
  const { requestId } = payload;
  if (typeof requestId !== 'string' || !requestId.trim()) {
    throw new RemoteError('side-question/invalid', 'A valid requestId is required.', { endpoint });
  }
  return { requestId: requestId.trim() };
}

export class SideQuestionRpcService extends TypertRemoteService {
  constructor(ctx: Context, private readonly service: SideQuestionService) {
    super(ctx, 'dshSideQuestion');
  }

  private async invoke(endpoint: string, payload: Payload) {
    const peer = this.ctx.invocation?.peer;
    if ((peer?.principal?.kind && peer.principal.kind !== 'owner') || peer?.interactions === 'none') {
      throw new RemoteError('side-question/unauthorized', 'Owner interaction permission is required.', { endpoint });
    }

    try {
      switch (endpoint) {
        case 'start':
          return await this.service.start(parseStart(payload, endpoint));
        case 'poll':
          return await this.service.poll(parsePoll(payload, endpoint));
        case 'cancel':
          return this.service.cancel(parseCancel(payload, endpoint));
        default:
          throw new RemoteError('side-question/invalid', `Unknown dshSideQuestion endpoint "${endpoint}".`, { endpoint });
      }
    } catch (error) {
      if (remoteErrorOf(error)) throw error;
      throw new RemoteError(
        'side-question/error',
        error instanceof Error ? error.message : 'Side question request failed.',
        { endpoint },
        { cause: error },
      );
    }
  }

  @Remote
  async call(endpoint: string, payload: Payload) {
    return this.invoke(endpoint, payload);
  }

  @Remote
  async start(payload: Payload) {
    return this.invoke('start', payload);
  }

  @Remote
  async poll(payload: Payload) {
    return this.invoke('poll', payload);
  }

  @Remote
  async cancel(payload: Payload) {
    return this.invoke('cancel', payload);
  }
}
