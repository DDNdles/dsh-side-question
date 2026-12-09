import type {
  CancelSideQuestionInput,
  CancelSideQuestionResult,
  PollSideQuestionInput,
  PollSideQuestionResult,
  StartSideQuestionInput,
  StartSideQuestionResult,
} from '../core/types.js';

interface Endpoints {
  start: [StartSideQuestionInput, StartSideQuestionResult];
  poll: [PollSideQuestionInput, PollSideQuestionResult];
  cancel: [CancelSideQuestionInput, CancelSideQuestionResult];
}

type Endpoint = keyof Endpoints;
type RemoteNamespace = Partial<Record<Endpoint, (payload: Endpoints[Endpoint][0], signal?: AbortSignal) => Promise<unknown>>>;
type Remote = { dshSideQuestion?: RemoteNamespace };

export interface RpcContext {
  get?(name: 'remote'): Remote | undefined;
  remote?: Remote;
  connection: {
    rpc: {
      call(
        path: string,
        method: string,
        input: { args: { endpoint: Endpoint; payload: Endpoints[Endpoint][0] } },
        signal?: AbortSignal,
      ): Promise<unknown>;
    };
  };
}

export class RemoteCallError extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) {
    super(message);
    this.name = 'RemoteCallError';
  }
}

export function unwrapRemote<T>(result: unknown): T {
  if (result && typeof result === 'object' && 'ok' in result) {
    const envelope = result as {
      ok: boolean;
      value?: T;
      error?: { code?: string; message?: string; details?: unknown };
    };
    if (envelope.ok) return envelope.value as T;
    const error = envelope.error;
    throw new RemoteCallError(
      error?.code ?? 'side-question/error',
      error?.message ?? 'Side question request failed',
      error?.details,
    );
  }
  return result as T;
}

export async function rpc<K extends Endpoint>(
  ctx: RpcContext,
  endpoint: K,
  payload: Endpoints[K][0],
  signal?: AbortSignal,
): Promise<Endpoints[K][1]> {
  const namespace = (ctx.get?.('remote') ?? ctx.remote)?.dshSideQuestion;
  const method = namespace?.[endpoint];
  const response = typeof method === 'function'
    ? await method.call(namespace, payload, signal)
    : await ctx.connection.rpc.call('/api', 'dshSideQuestion/call', { args: { endpoint, payload } }, signal);
  return unwrapRemote<Endpoints[K][1]>(response);
}
