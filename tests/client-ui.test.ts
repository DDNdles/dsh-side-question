import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { apply, inject, PLUGIN_ID, type ClientContext } from '../src/client/index.js';
import { SelectionPill } from '../src/client/SelectionPill.js';

describe('client/ui & native dsh-sidebar-chat integration', () => {
  it('declares mandatory Cordis injection on dshSidebarChat, sessions, and conversation', () => {
    expect(inject).toContain('dshSidebarChat');
    expect(inject).toContain('sessions');
    expect(inject).toContain('conversation');
  });

  it('renders the floating Quote | Side Question selection pill with shortcut hints', () => {
    const html = renderToStaticMarkup(
      createElement(SelectionPill, {
        sessionId: 'parent-1',
        dismiss: () => {},
        readText: () => 'React',
        clearSelection: () => {},
        inputActions: { insertQuote: () => true },
        onSideQuestion: () => {},
        t: (key) => (key === 'pill.quote' ? 'Quote' : 'Side Question'),
      }),
    );

    expect(html).toContain('data-action="quote"');
    expect(html).toContain('data-action="side-question"');
    expect(html).toContain('Quote');
    expect(html).toContain('Side Question');
    expect(html).toContain('Ctrl+L');
    expect(html).toContain('Ctrl+E');
  });

  it('creates a detached blank session, opens it via dsh-sidebar-chat interactive mode, and inserts native quote chip', async () => {
    let createdCount = 0;
    const createCalls: unknown[] = [];
    const sidebarOpens: unknown[] = [];
    const insertedQuotes: Array<{ scope: unknown; text: string }> = [];
    const focusCalls: unknown[] = [];
    const rpcCalls: unknown[] = [];
    const retainState = new Map<string, { referenceCount: number; retainedBy: Record<string, number> }>();
    const retainListeners = new Map<string, Set<() => void>>();
    let pillInject: ((sessionId: string) => { onSideQuestion?: (id: string, q: string, ex?: string) => void }) | undefined;

    const notifyRetain = (id: string) => {
      for (const fn of retainListeners.get(id) ?? []) fn();
    };

    const ctx: ClientContext = {
      locale: {
        register: () => () => {},
        bind: () => (key) => (key === 'tab.title' ? 'Side Question' : key),
      },
      sessions: {
        list: {
          getSnapshot: () => ({
            byId: {
              'parent-1': { cwd: 'D:/workspace/demo' },
              'side-1': { cwd: 'D:/workspace/demo' },
              'side-2': { cwd: 'D:/workspace/demo' },
            },
          }),
        },
        async create(opts) {
          createCalls.push(opts);
          createdCount += 1;
          return `side-${createdCount}`;
        },
        retain(target, options) {
          const cur = retainState.get(target) ?? { referenceCount: 0, retainedBy: {} };
          cur.referenceCount += 1;
          cur.retainedBy[options.source] = (cur.retainedBy[options.source] ?? 0) + 1;
          retainState.set(target, cur);
          notifyRetain(target);
          return {
            sessionId: target,
            binding: { ctx: { scopeSessionId: target } },
            release() {
              cur.referenceCount = Math.max(0, cur.referenceCount - 1);
              cur.retainedBy[options.source] = Math.max(0, (cur.retainedBy[options.source] ?? 1) - 1);
              notifyRetain(target);
            },
          };
        },
        retainInfo(id) {
          return {
            getSnapshot: () => retainState.get(id) ?? { referenceCount: 0, retainedBy: {} },
            subscribe(listener) {
              let set = retainListeners.get(id);
              if (!set) {
                set = new Set();
                retainListeners.set(id, set);
              }
              set.add(listener);
              return () => set!.delete(listener);
            },
          };
        },
        scope(id) {
          return { scopeSessionId: id };
        },
      },
      conversation: {
        input: {
          for(actx) {
            return {
              insertQuote(text) {
                insertedQuotes.push({ scope: actx, text });
                return true;
              },
              focus() {
                focusCalls.push(actx);
              },
            };
          },
        },
      },
      dshSidebarChat: {
        version: '0.1.3',
        kind: 'dshSidebarChat',
        protocol: 'sidebarchat',
        openSession(options) {
          sidebarOpens.push(options);
          // Simulate dsh-sidebar-chat resource provider retaining the session in the sidebar
          const cur = retainState.get(options.sessionId) ?? { referenceCount: 0, retainedBy: {} };
          if (!cur.retainedBy.sidebarChat) {
            cur.referenceCount += 1;
            cur.retainedBy.sidebarChat = 1;
            retainState.set(options.sessionId, cur);
            notifyRetain(options.sessionId);
          }
          return `dsh-resource://sidebarchat/session/${options.sessionId}?interactive=1`;
        },
      },
      connection: {
        rpc: {
          call: vi.fn(async (_path, _method, input) => {
            rpcCalls.push(input);
            return { ok: true, value: { attached: true, inheritedModel: false } };
          }),
        },
      },
      slots: {
        inject: (_name, register) => register(),
        register(def) {
          if (def.name === 'conversation.chat.text-interaction' && def.key === 'quote') {
            pillInject = def.inject as typeof pillInject;
          }
          return () => {};
        },
      },
      effect(fn) {
        fn();
      },
    };

    apply(ctx);
    expect(PLUGIN_ID).toBe('dsh-side-question');
    expect(pillInject).toBeDefined();

    // 1. First side-question click creates a detached blank session (cwd only, no workspaceId)
    pillInject!('parent-1').onSideQuestion!('parent-1', 'first quote', 'first excerpt');
    await new Promise((r) => setTimeout(r, 30));

    expect(createCalls).toEqual([{ cwd: 'D:/workspace/demo' }]);
    expect(sidebarOpens).toEqual([
      {
        sessionId: 'side-1',
        title: 'Side Question',
        interactive: true,
        preferNewPane: false,
      },
    ]);
    expect(insertedQuotes).toEqual([{ scope: { scopeSessionId: 'side-1' }, text: 'first quote' }]);
    expect(focusCalls.length).toBeGreaterThanOrEqual(1);
    expect(rpcCalls).toHaveLength(1);
    // Bridge tempRef was released after sidebarChat took over
    expect(retainState.get('side-1')?.retainedBy.sideQuestion).toBe(0);
    expect(retainState.get('side-1')?.retainedBy.sidebarChat).toBe(1);

    // 2. Second click while sidebar tab is still open reuses side-1 and appends a second native quote chip
    pillInject!('parent-1').onSideQuestion!('parent-1', 'second quote', 'second excerpt');
    await new Promise((r) => setTimeout(r, 30));

    expect(createCalls).toHaveLength(1);
    expect(insertedQuotes).toHaveLength(2);
    expect(insertedQuotes[1]).toEqual({ scope: { scopeSessionId: 'side-1' }, text: 'second quote' });

    // 3. Closing the sidebar tab drops referenceCount to 0 -> next click creates a fresh side-2 session
    retainState.set('side-1', { referenceCount: 0, retainedBy: { sidebarChat: 0, sideQuestion: 0 } });
    pillInject!('parent-1').onSideQuestion!('parent-1', 'fresh quote', 'fresh excerpt');
    await new Promise((r) => setTimeout(r, 30));

    expect(createCalls).toHaveLength(2);
    expect(sidebarOpens.at(-1)).toMatchObject({ sessionId: 'side-2', interactive: true });
    expect(insertedQuotes.at(-1)).toEqual({ scope: { scopeSessionId: 'side-2' }, text: 'fresh quote' });
  });
});
