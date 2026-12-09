import type { Context } from '@deepseek-ai/cordis';
import { Remote, RemoteError, remoteErrorOf, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { AttachSideContextInput } from '../core/types.js';
import type { SideQuestionContextService } from './service.js';

declare module '@deepseek-ai/dsh-typert-protocol/types' {
  interface RemoteErrorDetailsMap {
    'side-question/unauthorized': { endpoint: string };
    'side-question/invalid': { endpoint: string };
    'side-question/error': { endpoint: string };
  }
}

type Payload = Record<string, unknown>;

function parseAttachContext(payload: Payload, endpoint: string): AttachSideContextInput {
  const { sideSessionId, parentSessionId, quote, sourceExcerpt } = payload;
  if (
    typeof sideSessionId !== 'string' ||
    !sideSessionId.trim() ||
    typeof parentSessionId !== 'string' ||
    !parentSessionId.trim()
  ) {
    throw new RemoteError(
      'side-question/invalid',
      'Non-empty sideSessionId and parentSessionId are required.',
      { endpoint },
    );
  }
  return {
    sideSessionId: sideSessionId.trim(),
    parentSessionId: parentSessionId.trim(),
    quote: typeof quote === 'string' ? quote : undefined,
    sourceExcerpt: typeof sourceExcerpt === 'string' ? sourceExcerpt : undefined,
  };
}

export class SideQuestionRpcService extends TypertRemoteService {
  constructor(ctx: Context, private readonly service: SideQuestionContextService) {
    super(ctx, 'dshSideQuestion');
  }

  private async invoke(endpoint: string, payload: Payload, signal?: AbortSignal) {
    const peer = this.ctx.invocation?.peer;
    if ((peer?.principal?.kind && peer.principal.kind !== 'owner') || peer?.interactions === 'none') {
      throw new RemoteError('side-question/unauthorized', 'Owner interaction permission is required.', { endpoint });
    }

    try {
      switch (endpoint) {
        case 'attachContext':
          return await this.service.attachContext(parseAttachContext(payload, endpoint), signal);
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
  async call(endpoint: string, payload: Payload, signal?: AbortSignal) {
    return this.invoke(endpoint, payload, signal);
  }

  @Remote
  async attachContext(payload: Payload, signal?: AbortSignal) {
    return this.invoke('attachContext', payload, signal);
  }
}
