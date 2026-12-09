import type { ComponentType } from 'react';
import de from '../../locale/de.json' with { type: 'json' };
import en from '../../locale/en.json' with { type: 'json' };
import es from '../../locale/es.json' with { type: 'json' };
import fr from '../../locale/fr.json' with { type: 'json' };
import ja from '../../locale/ja.json' with { type: 'json' };
import pt from '../../locale/pt.json' with { type: 'json' };
import ru from '../../locale/ru.json' with { type: 'json' };
import zh from '../../locale/zh.json' with { type: 'json' };
import { flattenDictionary, type LocaleRuntime } from './locale.js';
import type { RpcContext } from './rpc.js';
import { captureSelectedMessageExcerpt, SelectionPill, type SelectionPillProps } from './SelectionPill.js';
import { SideQuestionPanel, type SideQuestionPanelProps } from './SideQuestionPanel.js';
import { SideQuestionStore } from './store.js';
import { SIDE_QUESTION_CSS } from './styles.js';

export const PLUGIN_ID = 'dsh-side-question';
export const TAB_KIND = 'dshSideQuestion';
const NS = PLUGIN_ID;
const STYLE_TAG_ID = `${PLUGIN_ID}/styles`;

type Dispose = () => void;

interface ShortcutRegistry {
  register(definition: {
    id: string;
    label: () => string;
    aliases?: string[];
    defaults: Record<string, { code: string; modifiers: string[] }>;
    regions: string[];
    modals: string[];
    resolve: (input: { target: Element | null }) => { status: 'handled'; run: () => void } | { status: 'blocked'; reason: string };
  }): Dispose;
}

interface SidebarRightController {
  openTab(kind: string, options?: Record<string, unknown>): void;
  commandTarget?(element: Element | null): { sessionId?: string } | undefined;
  openTabFromTarget?(kind: string, target: unknown): void;
}

interface SidebarRightTabsRegistry {
  register(definition: {
    id: string;
    kind: string;
    multiple?: boolean;
    keepMounted?: boolean;
    priority?: 'extension' | 'builtin' | 'fallback';
    title: () => string;
  }): Dispose;
}

interface TextInteractionRequest {
  readonly trigger: 'selection' | 'contextmenu';
  readonly sessionId: string;
  readonly readText: () => string | null;
  readonly open: () => void;
}

interface ClientContext extends RpcContext {
  locale: LocaleRuntime;
  sessions?: {
    binding?(sessionId: string): { session: { getSnapshot(): { removed?: boolean } } } | undefined;
  };
  uiConversation?: {
    interactions?: {
      register(definition: { id: string; onInteraction: (request: TextInteractionRequest) => void }): Dispose;
    };
  };
  sidebarRight: SidebarRightController;
  sidebarRightTabs: SidebarRightTabsRegistry;
  slots: {
    inject(name: string, register: () => Dispose): Dispose;
    register<Props>(
      definition: {
        name: string;
        key?: string;
        id?: string;
        priority?: number;
        locale?: string;
        inject?: (sessionId: string) => Partial<Props>;
      },
      component: ComponentType<Props>,
    ): Dispose;
  };
  inject?(services: readonly string[], callback: (scope: ClientContext & { shortcuts?: ShortcutRegistry }) => void): void;
  effect(register: () => Dispose | undefined, label?: string): void;
}

export const inject = ['connection', 'locale', 'slots', 'sessions', 'uiConversation', 'sidebarRight', 'sidebarRightTabs'];

export function apply(ctx: ClientContext): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return undefined;
    if (document.querySelector(`style[data-plugin-css=${JSON.stringify(STYLE_TAG_ID)}]`)) return undefined;
    const tag = document.createElement('style');
    tag.dataset.plugin = PLUGIN_ID;
    tag.dataset.pluginCss = STYLE_TAG_ID;
    tag.textContent = SIDE_QUESTION_CSS;
    document.head.append(tag);
    return () => tag.remove();
  }, `${PLUGIN_ID}: styles`);

  ctx.effect(
    () => ctx.locale.register(
      NS,
      Object.fromEntries(
        Object.entries({ zh, en, ja, de, es, fr, pt, ru }).map(
          ([language, dictionary]) => [language, flattenDictionary(dictionary)],
        ),
      ),
    ),
    `${PLUGIN_ID}: locale`,
  );

  const t = ctx.locale.bind(NS);
  const store = new SideQuestionStore();
  ctx.effect(() => () => store.dispose(), `${PLUGIN_ID}: store`);

  const openSideQuestion = (sessionId: string, quote?: string, sourceExcerpt?: string) => {
    if (quote) {
      store.attachQuote(sessionId, quote, sourceExcerpt);
    } else {
      store.focus(sessionId);
    }
    ctx.sidebarRight.openTab(TAB_KIND);
  };

  // Register right-sidebar page tab (single tab per pane, no resource protocol needed)
  ctx.effect(
    () => ctx.sidebarRightTabs.register({
      id: PLUGIN_ID,
      kind: TAB_KIND,
      keepMounted: true,
      priority: 'extension',
      title: () => t('tab.title'),
    }),
    `${PLUGIN_ID}: sidebar tab type`,
  );

  ctx.effect(
    () => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register<SideQuestionPanelProps>(
      {
        name: 'sidebar.right.pane.tab',
        key: PLUGIN_ID,
        locale: NS,
        inject: (sessionId) => ({ sessionId, ctx, store, t }),
      },
      SideQuestionPanel,
    )),
    `${PLUGIN_ID}: sidebar tab body`,
  );

  // Shadow native `quote` selection pill at priority -10 so both Quote (Ctrl+L)
  // and Side Question (Ctrl+E) appear together cleanly, restoring native Quote on unload.
  const selectionInject = (sessionId: string): Partial<SelectionPillProps> => ({
    sessionId,
    onSideQuestion: openSideQuestion,
    t,
  });

  ctx.effect(
    () => ctx.slots.inject('conversation.chat.text-interaction', () => ctx.slots.register<SelectionPillProps>(
      {
        name: 'conversation.chat.text-interaction',
        key: 'quote',
        priority: -10,
        locale: NS,
        inject: selectionInject,
      },
      SelectionPill,
    )),
    `${PLUGIN_ID}: selection pill (quote shadow)`,
  );

  // Fallback interaction when dsh-message-quotes is absent or does not open (e.g. read-only subagent)
  if (ctx.uiConversation?.interactions?.register) {
    ctx.effect(
      () => ctx.uiConversation!.interactions!.register({
        id: PLUGIN_ID,
        onInteraction(request) {
          if (request.trigger !== 'selection' || request.readText() === null) return;
          const binding = ctx.sessions?.binding?.(request.sessionId);
          if (binding && binding.session.getSnapshot().removed) return;
          request.open();
        },
      }),
      `${PLUGIN_ID}: selection fallback interaction`,
    );

    ctx.effect(
      () => ctx.slots.inject('conversation.chat.text-interaction', () => ctx.slots.register<SelectionPillProps>(
        {
          name: 'conversation.chat.text-interaction',
          key: PLUGIN_ID,
          locale: NS,
          inject: selectionInject,
        },
        SelectionPill,
      )),
      `${PLUGIN_ID}: selection pill (fallback)`,
    );
  }

  // Optional Ctrl+E / Cmd+E shortcut to open Side Question directly
  if (typeof ctx.inject === 'function') {
    ctx.inject(['shortcuts'], (scope) => {
      if (!scope.shortcuts?.register) return;
      scope.effect(
        () => scope.shortcuts!.register({
          id: 'sideQuestion.open',
          label: () => t('shortcut.label'),
          aliases: ['side question', 'btw', '侧边提问'],
          defaults: {
            'desktop:macos': { code: 'KeyE', modifiers: ['primary'] },
            'desktop:windows': { code: 'KeyE', modifiers: ['primary'] },
            'desktop:linux': { code: 'KeyE', modifiers: ['primary'] },
            'web:macos': { code: 'KeyE', modifiers: ['primary'] },
            'web:windows': { code: 'KeyE', modifiers: ['primary'] },
          },
          regions: ['page', 'editable'],
          modals: [],
          resolve: ({ target }) => {
            const resolved = ctx.sidebarRight.commandTarget?.(target);
            if (!resolved) return { status: 'blocked', reason: t('shortcut.noSession') };
            return {
              status: 'handled',
              run: () => {
                const selection = typeof window !== 'undefined' && typeof window.getSelection === 'function'
                  ? window.getSelection()
                  : null;
                const selectedText = selection && !selection.isCollapsed ? selection.toString().trim() : '';
                const sourceExcerpt = selectedText ? captureSelectedMessageExcerpt() : undefined;
                if (resolved.sessionId) {
                  if (selectedText && sourceExcerpt) {
                    store.attachQuote(resolved.sessionId, selectedText, sourceExcerpt);
                    selection?.removeAllRanges();
                  } else {
                    store.focus(resolved.sessionId);
                  }
                }
                if (ctx.sidebarRight.openTabFromTarget) {
                  ctx.sidebarRight.openTabFromTarget(TAB_KIND, resolved);
                } else {
                  ctx.sidebarRight.openTab(TAB_KIND);
                }
              },
            };
          },
        }),
        `${PLUGIN_ID}: shortcut`,
      );
    });
  }
}
