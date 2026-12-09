import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  QuotePreview: ({ text, removal }: { text: string; removal?: { label: string } }) =>
    React.createElement(
      'span',
      { 'data-quote-preview': '', 'data-removable': removal ? 'true' : undefined },
      text,
    ),
  MarkdownText: ({ text, streaming }: { text: string; streaming?: boolean }) =>
    React.createElement('div', { 'data-markdown-text': '', 'data-streaming': String(Boolean(streaming)) }, text),
  IconQuestionOutlineRegular: () => React.createElement('svg', { 'data-icon': 'question' }),
  IconSendOutlineRegular: () => React.createElement('svg', { 'data-icon': 'send' }),
  IconStopFillRegular: () => React.createElement('svg', { 'data-icon': 'stop' }),
  IconTrashOutlineRegular: () => React.createElement('svg', { 'data-icon': 'trash' }),
  IconCopyOutlineRegular: () => React.createElement('svg', { 'data-icon': 'copy' }),
  IconCheckOutlineRegular: () => React.createElement('svg', { 'data-icon': 'check' }),
}));

import { apply, PLUGIN_ID, TAB_KIND } from '../src/client/index.js';
import { SelectionPill } from '../src/client/SelectionPill.js';
import { SideQuestionPanel } from '../src/client/SideQuestionPanel.js';
import { SideQuestionStore } from '../src/client/store.js';

describe('client UI & registrations', () => {
  test('apply registers right-sidebar tab, quote-shadowing selection pill, and fallback interaction', () => {
    const slotRegs: Array<{ name: string; key?: string; priority?: number }> = [];
    const tabRegs: Array<{ id: string; kind: string; priority?: string }> = [];
    const interactionRegs: Array<{ id: string }> = [];
    const shortcutRegs: Array<{ id: string }> = [];
    const openedTabs: string[] = [];
    const disposers: Array<() => void> = [];

    const ctx = {
      connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
      locale: {
        register: () => () => undefined,
        bind: () => (key: string) => key,
      },
      sessions: {
        binding: () => ({ session: { getSnapshot: () => ({ removed: false }) } }),
      },
      uiConversation: {
        interactions: {
          register: (def: { id: string }) => {
            interactionRegs.push(def);
            return () => undefined;
          },
        },
      },
      sidebarRight: {
        openTab: (kind: string) => openedTabs.push(kind),
      },
      sidebarRightTabs: {
        register: (def: { id: string; kind: string; priority?: string }) => {
          tabRegs.push(def);
          return () => undefined;
        },
      },
      slots: {
        inject: (_name: string, register: () => () => void) => register(),
        register: (def: { name: string; key?: string; priority?: number }) => {
          slotRegs.push(def);
          return () => undefined;
        },
      },
      shortcuts: {
        register: (def: { id: string }) => {
          shortcutRegs.push(def);
          return () => undefined;
        },
      },
      inject: (_services: readonly string[], cb: (scope: unknown) => void) => cb(ctx),
      effect: (fn: () => (() => void) | undefined) => {
        const dispose = fn();
        if (dispose) disposers.push(dispose);
      },
    };

    apply(ctx as never);

    expect(tabRegs).toEqual([
      expect.objectContaining({ id: PLUGIN_ID, kind: TAB_KIND, priority: 'extension' }),
    ]);
    expect(slotRegs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'sidebar.right.pane.tab', key: PLUGIN_ID }),
        expect.objectContaining({ name: 'conversation.chat.text-interaction', key: 'quote', priority: -10 }),
        expect.objectContaining({ name: 'conversation.chat.text-interaction', key: PLUGIN_ID }),
      ]),
    );
    expect(interactionRegs).toEqual([expect.objectContaining({ id: PLUGIN_ID })]);
    expect(shortcutRegs).toEqual([expect.objectContaining({ id: 'sideQuestion.open' })]);
    expect(openedTabs).toEqual([]);

    for (const dispose of disposers) dispose();
  });

  test('SelectionPill renders Quote (Ctrl+L) and Side Question (Ctrl+E)', () => {
    const html = renderToStaticMarkup(
      React.createElement(SelectionPill, {
        sessionId: 's1',
        dismiss: () => undefined,
        readText: () => 'React',
        clearSelection: () => undefined,
        inputActions: { insertQuote: () => true },
        onSideQuestion: () => undefined,
        t: (key) => (key === 'pill.quote' ? 'Quote' : 'Side Question'),
      }),
    );

    expect(html).toContain('Quote');
    expect(html).toContain('Ctrl+L');
    expect(html).toContain('Side Question');
    expect(html).toContain('Ctrl+E');
  });

  test('SideQuestionPanel renders native QuotePreview in composer and sent turns + MarkdownText reply', () => {
    const store = new SideQuestionStore();
    store.beginTurn('s1', {
      id: 't1',
      question: 'What is alternate?',
      quote: 'React alternate fiber',
      answer: 'It points to the double-buffered workInProgress fiber.',
      streaming: false,
    });
    store.attachQuote('s1', 'commitRoot phase');

    const html = renderToStaticMarkup(
      React.createElement(SideQuestionPanel, {
        sessionId: 's1',
        ctx: { connection: { rpc: { call: async () => ({ ok: true, value: {} }) } } },
        store,
        t: (key) => key,
      }),
    );

    expect(html).toContain('data-quote-preview=""');
    expect(html).toContain('React alternate fiber');
    expect(html).toContain('commitRoot phase');
    expect(html).toContain('data-removable="true"');
    expect(html).toContain('data-markdown-text=""');
    expect(html).toContain('double-buffered workInProgress fiber');

    // Verify per-session isolation
    expect(store.getSnapshot('s2').turns).toHaveLength(0);
    expect(store.getSnapshot('s2').pendingQuote).toBeNull();
    store.dispose();
  });
});
