import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import { SideQuestionRpcService } from './rpc.js';
import { SideQuestionService } from './service.js';

export const name = 'dsh-side-question';
export const inject = ['llm', 'typertGateway'];
export const Config = Schema.object({});

export function apply(ctx: Context): void {
  const service = new SideQuestionService(ctx);

  ctx.effect(() => () => service.dispose(), 'dsh-side-question: dispose active streams');
  ctx.on('session/event', (session, event) => service.onSessionEvent(session, event));
  ctx.on('session/disposed', (session) => service.onSessionDisposed(session));

  new SideQuestionRpcService(ctx, service);
}
