import { describe, expect, test } from 'vitest';
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm';
import { SideQuestionService } from '../src/host/service.js';
import { SideQuestionRpcService } from '../src/host/rpc.js';

function createMockContext(chunks: StreamChunk[], delayMs = 5) {
  const captured: GenerateOptions[] = [];
  const services = new Map<string, unknown>();
  services.set('llm', {
    async *stream(options: GenerateOptions) {
      captured.push(options);
      for (const chunk of chunks) {
        if (options.signal?.aborted) {
          throw new Error('Aborted');
        }
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
        yield chunk;
      }
    },
  });
  services.set('agentDefaultModel', {
    currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
  });
  const ctx = {
    get: (name: string) => services.get(name),
    logger: { warn: () => undefined },
  };
  return { ctx, captured, services };
}

describe('host SideQuestionService & RPC', () => {
  test('streams deltas via start + poll and sends ONLY bounded local context', async () => {
    const { ctx, captured } = createMockContext([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'Double ' },
      { type: 'text-delta', index: 0, text: 'buffering.' },
      { type: 'block-end', index: 0, block: { type: 'text', text: 'Double buffering.' } },
      { type: 'finish', reason: { kind: 'stop' } },
    ]);
    const service = new SideQuestionService(ctx as never);

    // Feed multiple parent turns into the live ring
    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'turn/start', seq: 1, time: 1, data: { turn: 1 } } as never,
    );
    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'user/message', seq: 2, time: 2, surfaceOp: 'append', data: { content: [{ type: 'text', text: 'Old secret turn' }] } } as never,
    );
    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'assistant/message', seq: 3, time: 3, surfaceOp: 'append', data: { turn: 1, message: { content: [{ type: 'text', text: 'Old secret reply' }] } } } as never,
    );
    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'turn/end', seq: 4, time: 4, data: { turn: 1, reason: { kind: 'completed' } } } as never,
    );

    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'turn/start', seq: 5, time: 5, data: { turn: 2 } } as never,
    );
    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'user/message', seq: 6, time: 6, surfaceOp: 'append', data: { content: [{ type: 'text', text: 'Explain React alternate' }] } } as never,
    );
    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'assistant/message', seq: 7, time: 7, surfaceOp: 'append', data: { turn: 2, message: { content: [{ type: 'text', text: 'React alternate links current and workInProgress trees.' }] } } } as never,
    );
    service.onSessionEvent(
      { id: 's1' as never },
      { type: 'turn/end', seq: 8, time: 8, data: { turn: 2, reason: { kind: 'completed' } } } as never,
    );

    const started = await service.start({
      sessionId: 's1',
      question: 'What is workInProgress?',
      quote: 'workInProgress trees',
    });
    expect(started.model).toBe('deepseek-chat');

    let text = '';
    let offset = 0;
    let done = false;
    for (let i = 0; i < 20 && !done; i++) {
      const res = await service.poll({ requestId: started.requestId, offset });
      text += res.delta;
      offset = res.offset;
      done = res.done;
    }

    expect(done).toBe(true);
    expect(text).toBe('Double buffering.');
    expect(captured).toHaveLength(1);
    expect(captured[0]?.system).toContain('Explain React alternate');
    expect(captured[0]?.system).not.toContain('Old secret');
    expect(captured[0]?.messages).toHaveLength(1);

    service.dispose();
  });

  test('cancel aborts an in-flight stream cleanly', async () => {
    const { ctx } = createMockContext([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: 'Part 1' },
      { type: 'text-delta', index: 0, text: 'Part 2' },
    ], 80);
    const service = new SideQuestionService(ctx as never);

    const started = await service.start({ sessionId: 's2', question: 'Slow question' });
    const cancelled = service.cancel({ requestId: started.requestId });
    expect(cancelled.cancelled).toBe(true);

    const polled = await service.poll({ requestId: started.requestId, offset: 0 });
    expect(polled.done).toBe(true);
    expect(polled.aborted).toBe(true);
    service.dispose();
  });

  test('RPC rejects unauthorized peers and validates payloads', async () => {
    const { ctx } = createMockContext([]);
    const service = new SideQuestionService(ctx as never);
    const rpc = Object.create(SideQuestionRpcService.prototype) as SideQuestionRpcService;
    (rpc as unknown as { service: SideQuestionService; ctx: unknown }).service = service;
    (rpc as unknown as { ctx: unknown }).ctx = {
      invocation: { peer: { principal: { kind: 'guest' }, interactions: 'answer' } },
    };

    await expect(rpc.start({ sessionId: 's1', question: 'hi' })).rejects.toThrow(/Owner interaction permission/);

    (rpc as unknown as { ctx: unknown }).ctx = {
      invocation: { peer: { principal: { kind: 'owner' }, interactions: 'answer' } },
    };
    await expect(rpc.start({ sessionId: '', question: 'hi' })).rejects.toThrow(/sessionId and question are required/);

    service.dispose();
  });
});
