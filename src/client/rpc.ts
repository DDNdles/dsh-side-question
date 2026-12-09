import type { AttachSideContextInput, AttachSideContextResult } from '../core/types.js';

interface Endpoints {
  attachContext: [AttachSideContextInput, AttachSideContextResult];
}

type Endpoint = keyof Endpoints;
type RemoteNamespace = Partial<Record<Endpoint, (payload: Endpoints[Endpoint][0], signal?: AbortSignal) => Promise<unknown>>>;
type Remote = { dshSideQuestion?: RemoteNamespace };

export interface RpcContext {
  get?(name: 'remote'): Remote | undefined;
  remote?: Remote;
  connection?: {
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

export async function attachSideContext(
  ctx: RpcContext,
  payload: AttachSideContextInput,
  signal?: AbortSignal,
): Promise<AttachSideContextResult> {
  const remote = typeof ctx.get === 'function' ? ctx.get('remote') : ctx.remote;
  const namespace = remote?.dshSideQuestion;
  const method = namespace?.attachContext;
  if (typeof method === 'function') {
    return unwrapRemote<AttachSideContextResult>(await method.call(namespace, payload, signal));
  }
  if (!ctx.connection?.rpc?.call) {
    return { attached: false, inheritedModel: false };
  }
  const response = await ctx.connection.rpc.call(
    '/api',
    'dshSideQuestion/call',
    { args: { endpoint: 'attachContext', payload } },
    signal,
  );
  return unwrapRemote<AttachSideContextResult>(response);
}
