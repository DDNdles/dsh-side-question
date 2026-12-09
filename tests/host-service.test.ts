import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import { SideQuestionContextService } from '../src/host/service.js';

function makeTurnEvents(turn: number, userText: string, assistantText: string): SessionEvent[] {
  return [
    { type: 'turn/start', seq: turn * 10, time: turn * 1000, data: { turn } } as unknown as SessionEvent,
    {
      type: 'user/message',
      seq: turn * 10 + 1,
      time: turn * 1000 + 1,
      surfaceOp: 'append',
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: userText }] },
    } as unknown as SessionEvent,
    {
      type: 'assistant/message',
      seq: turn * 10 + 2,
      time: turn * 1000 + 2,
      surfaceOp: 'append',
      data: { turn, message: { content: [{ type: 'text', text: assistantText }] } },
    } as unknown as SessionEvent,
    { type: 'turn/end', seq: turn * 10 + 3, time: turn * 1000 + 3, data: { turn } } as unknown as SessionEvent,
  ];
}

describe('host/service', () => {
  it('attaches ONLY the single matching turn excerpt and never leaks unrelated parent turns', async () => {
    const selectedModels: unknown[] = [];
    const ctx = {
      get(name: string) {
        if (name === 'agents') {
          return {
            get(id: string) {
              if (id === 'parent-1') {
                return { model: { current: () => ({ provider: 'deepseek', model: 'deepseek-reasoner' }) } };
              }
              if (id === 'side-1') {
                return { model: { select: (sel: unknown) => selectedModels.push(sel) } };
              }
              return undefined;
            },
          };
        }
        return undefined;
      },
    } as unknown as Context;

    const service = new SideQuestionContextService(ctx);
    const parent = { id: 'parent-1' as never };
    for (const event of [
      ...makeTurnEvents(1, 'Unrelated secret turn 1', 'SECRET_HISTORY_DO_NOT_INCLUDE'),
      ...makeTurnEvents(2, 'Explain alternate fiber', 'React maintains a double-buffered alternate fiber tree for work-in-progress commits.'),
      ...makeTurnEvents(3, 'Another unrelated turn', 'ANOTHER_SECRET_TURN_3'),
    ]) {
      service.onSessionEvent(parent, event);
    }

    const result = await service.attachContext({
      sideSessionId: 'side-1',
      parentSessionId: 'parent-1',
      quote: 'alternate fiber tree',
    });

    expect(result).toEqual({ attached: true, inheritedModel: true });
    expect(selectedModels).toEqual([{ provider: 'deepseek', model: 'deepseek-reasoner' }]);

    const sideSection = service.renderSystemSection('side-1');
    expect(sideSection).toContain('alternate fiber tree');
    expect(sideSection).toContain('Explain alternate fiber');
    expect(sideSection).not.toContain('SECRET_HISTORY_DO_NOT_INCLUDE');
    expect(sideSection).not.toContain('ANOTHER_SECRET_TURN_3');

    // Normal sessions receive zero injected prompt content
    expect(service.renderSystemSection('parent-1')).toBe('');
    expect(service.renderSystemSection('unrelated-session')).toBe('');
  });

  it('uses bounded DOM sourceExcerpt without querying session history when provided', async () => {
    const queryRead = vi.fn();
    const ctx = {
      get(name: string) {
        if (name === 'sessionQuery') return { read: queryRead };
        return undefined;
      },
    } as unknown as Context;

    const service = new SideQuestionContextService(ctx);
    const res = await service.attachContext({
      sideSessionId: 'side-2',
      parentSessionId: 'parent-2',
      quote: 'bounded window',
      sourceExcerpt: 'Surrounding paragraph explaining how bounded window extraction keeps side questions tiny.',
    });

    expect(res.attached).toBe(true);
    expect(queryRead).not.toHaveBeenCalled();
    expect(service.renderSystemSection('side-2')).toContain('bounded window');
  });

  it('cleans up stored side-question context when the session is disposed', async () => {
    const ctx = { get: () => undefined } as unknown as Context;
    const service = new SideQuestionContextService(ctx);
    await service.attachContext({
      sideSessionId: 'side-3',
      parentSessionId: 'parent-3',
      quote: 'cleanup test',
      sourceExcerpt: 'This is a cleanup test excerpt.',
    });

    expect(service.renderSystemSection('side-3')).toContain('cleanup test');
    service.onSessionDisposed({ id: 'side-3' as never });
    expect(service.renderSystemSection('side-3')).toBe('');
  });
});
