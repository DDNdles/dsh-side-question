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
import { attachSideContext, type RpcContext } from './rpc.js';
import { captureSelectedMessageExcerpt, SelectionPill, type SelectionPillProps } from './SelectionPill.js';
import { SIDE_QUESTION_CSS } from './styles.js';

export const PLUGIN_ID = 'dsh-side-question';
const NS = PLUGIN_ID;
const STYLE_TAG_ID = `${PLUGIN_ID}/styles`;
const BRIDGE_HOLD_TIMEOUT_MS = 3000;

type Dispose = () => void;

interface ObservableLike<T> {
  getSnapshot(): T;
  subscribe?(listener: () => void): Dispose;
}

interface SessionListSnapshot {
  byId?: Record<string, { cwd?: string; removed?: boolean; archived?: boolean } | undefined>;
}

interface SessionRetainInfo {
  readonly referenceCount: number;
  readonly retainedBy: Readonly<Record<string, number | undefined>>;
}

interface SessionReferenceLike {
  readonly sessionId: string;
  readonly binding?: { readonly ctx: unknown };
  release(): void;
}

interface SessionsServiceLike {
  readonly list?: ObservableLike<SessionListSnapshot>;
  create(opts?: { cwd?: string }): Promise<string>;
  retain(target: string, options: { source: string }): SessionReferenceLike;
  retainInfo?(id: string): ObservableLike<SessionRetainInfo>;
  scope?(id: string): unknown;
  binding?(id: string): { session: { getSnapshot(): { removed?: boolean } }; ctx?: unknown } | undefined;
}

interface SessionInputLike {
  insertQuote(text: string): boolean;
  focus(): void;
}

interface ConversationServiceLike {
  readonly input: {
    for(actx: unknown): SessionInputLike;
  };
}

export interface DshSidebarChatService {
  readonly version?: string;
  readonly kind: string;
  readonly protocol: string;
  openSession(options: {
    sessionId: string;
    parentSessionId?: string;
    title?: string;
    mode?: string;
    interactive?: boolean;
    preferNewPane?: boolean;
  }): string;
}

interface SidebarRightController {
  commandTarget?(element: Element | null): { sessionId?: string } | undefined;
}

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

interface TextInteractionRequest {
  readonly trigger: 'selection' | 'contextmenu';
  readonly sessionId: string;
  readonly readText: () => string | null;
  readonly open: () => void;
}

export interface ClientContext extends RpcContext {
  locale: LocaleRuntime;
  sessions: SessionsServiceLike;
  conversation: ConversationServiceLike;
  dshSidebarChat: DshSidebarChatService;
  sidebarRight?: SidebarRightController;
  uiConversation?: {
    interactions?: {
      register(definition: { id: string; onInteraction: (request: TextInteractionRequest) => void }): Dispose;
    };
  };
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

/**
 * Mandatory dependency on `dshSidebarChat` (provided by `dsh-sidebar-chat`),
 * plus DSH native sessions & conversation services.
 */
export const inject = [
  'connection',
  'locale',
  'slots',
  'sessions',
  'uiConversation',
  'conversation',
  'dshSidebarChat',
  'sidebarRight',
] as const;

function scheduleFrame(callback: () => void): void {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => callback());
  } else {
    setTimeout(callback, 16);
  }
}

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
    () =>
      ctx.locale.register(
        NS,
        Object.fromEntries(
          Object.entries({ zh, en, ja, de, es, fr, pt, ru }).map(([language, dictionary]) => [
            language,
            flattenDictionary(dictionary),
          ]),
        ),
      ),
    `${PLUGIN_ID}: locale`,
  );

  const t = ctx.locale.bind(NS);
  const activeSideSessions = new Map<string, string>();
  const pendingOpens = new Map<string, Promise<void>>();
  const activeReleases = new Set<Dispose>();

  ctx.effect(
    () => () => {
      for (const release of activeReleases) release();
      activeReleases.clear();
      activeSideSessions.clear();
      pendingOpens.clear();
    },
    `${PLUGIN_ID}: lifecycle`,
  );

  const isOpenSideSession = (sideSessionId: string): boolean => {
    const summary = ctx.sessions.list?.getSnapshot?.()?.byId?.[sideSessionId];
    if (summary?.removed || summary?.archived) return false;
    const retain = ctx.sessions.retainInfo?.(sideSessionId)?.getSnapshot?.();
    if (!retain) return false;
    return retain.referenceCount > 0;
  };

  const holdUntilSidebarTakesOver = (sideSessionId: string, tempRef: SessionReferenceLike, onMounted: () => void) => {
    let released = false;
    let unsubscribe: Dispose | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (released) return;
      released = true;
      activeReleases.delete(cleanup);
      unsubscribe?.();
      if (timer !== undefined) clearTimeout(timer);
      tempRef.release();
    };

    activeReleases.add(cleanup);

    const retainStore = ctx.sessions.retainInfo?.(sideSessionId);
    const check = () => {
      const info = retainStore?.getSnapshot?.();
      if (info && (info.retainedBy?.sidebarChat ?? 0) > 0) {
        scheduleFrame(onMounted);
        cleanup();
      }
    };

    if (typeof retainStore?.subscribe === 'function') {
      unsubscribe = retainStore.subscribe(check);
    }
    check();
    if (!released) {
      timer = setTimeout(cleanup, BRIDGE_HOLD_TIMEOUT_MS);
    }
  };

  const openSideQuestion = async (parentSessionId: string, quote?: string, sourceExcerpt?: string): Promise<void> => {
    const cleanQuote = quote?.trim() ?? '';
    const existing = activeSideSessions.get(parentSessionId);
    let sideSessionId = existing && isOpenSideSession(existing) ? existing : undefined;

    if (!sideSessionId) {
      const parentCwd = ctx.sessions.list?.getSnapshot?.()?.byId?.[parentSessionId]?.cwd;
      // Pass only `cwd` (never `workspaceId`) so the lightweight side-question
      // session inherits the directory without cluttering the left workspace sidebar.
      sideSessionId = await ctx.sessions.create(parentCwd ? { cwd: parentCwd } : {});
      activeSideSessions.set(parentSessionId, sideSessionId);
    }

    // Hold a short-lived reference across the 1-frame sidebar mount gap so
    // the native composer scope is synchronously ready for insertQuote().
    const tempRef = ctx.sessions.retain(sideSessionId, { source: 'sideQuestion' });

    const focusComposer = () => {
      const scope = ctx.sessions.scope?.(sideSessionId) ?? tempRef.binding?.ctx;
      if (!scope) return;
      try {
        ctx.conversation.input.for(scope).focus();
      } catch {
        // Ignore if session already closed.
      }
    };

    try {
      const scope = ctx.sessions.scope?.(sideSessionId) ?? tempRef.binding?.ctx;
      if (scope) {
        const input = ctx.conversation.input.for(scope);
        if (cleanQuote) {
          input.insertQuote(cleanQuote);
        }
        input.focus();
      }

      ctx.dshSidebarChat.openSession({
        sessionId: sideSessionId,
        title: t('tab.title'),
        interactive: true,
        preferNewPane: false,
      });

      holdUntilSidebarTakesOver(sideSessionId, tempRef, focusComposer);
    } catch (error) {
      tempRef.release();
      throw error;
    }

    // Best-effort host call: attaches ONLY the bounded local excerpt (never full parent history)
    // and mirrors the parent session's active model onto the fresh side-question session.
    void attachSideContext(ctx, {
      sideSessionId,
      parentSessionId,
      ...(cleanQuote ? { quote: cleanQuote } : {}),
      ...(sourceExcerpt ? { sourceExcerpt } : {}),
    }).catch(() => {});
  };

  const triggerSideQuestion = (parentSessionId: string, quote?: string, sourceExcerpt?: string): void => {
    const prev = pendingOpens.get(parentSessionId);
    const run = (prev ? prev.catch(() => {}) : Promise.resolve())
      .then(() => openSideQuestion(parentSessionId, quote, sourceExcerpt))
      .catch(() => {})
      .finally(() => {
        if (pendingOpens.get(parentSessionId) === run) {
          pendingOpens.delete(parentSessionId);
        }
      });
    pendingOpens.set(parentSessionId, run);
  };

  // Shadow native `quote` selection pill at priority -10 so both Quote (Ctrl+L)
  // and Side Question (Ctrl+E) appear together cleanly, restoring native Quote on unload.
  const selectionInject = (sessionId: string): Partial<SelectionPillProps> => ({
    sessionId,
    onSideQuestion: triggerSideQuestion,
    t,
  });

  ctx.effect(
    () =>
      ctx.slots.inject('conversation.chat.text-interaction', () =>
        ctx.slots.register<SelectionPillProps>(
          {
            name: 'conversation.chat.text-interaction',
            key: 'quote',
            priority: -10,
            locale: NS,
            inject: selectionInject,
          },
          SelectionPill,
        ),
      ),
    `${PLUGIN_ID}: selection pill (quote shadow)`,
  );

  // Fallback interaction when dsh-message-quotes is absent or does not open (e.g. read-only subagent)
  if (ctx.uiConversation?.interactions?.register) {
    ctx.effect(
      () =>
        ctx.uiConversation!.interactions!.register({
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
      () =>
        ctx.slots.inject('conversation.chat.text-interaction', () =>
          ctx.slots.register<SelectionPillProps>(
            {
              name: 'conversation.chat.text-interaction',
              key: PLUGIN_ID,
              locale: NS,
              inject: selectionInject,
            },
            SelectionPill,
          ),
        ),
      `${PLUGIN_ID}: selection pill (fallback)`,
    );
  }

  // Optional Ctrl+E / Cmd+E shortcut to open Side Question directly
  if (typeof ctx.inject === 'function') {
    ctx.inject(['shortcuts'], (scope) => {
      if (!scope.shortcuts?.register) return;
      scope.effect(
        () =>
          scope.shortcuts!.register({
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
              const resolved = ctx.sidebarRight?.commandTarget?.(target);
              if (!resolved?.sessionId) return { status: 'blocked', reason: t('shortcut.noSession') };
              const targetSessionId = resolved.sessionId;
              return {
                status: 'handled',
                run: () => {
                  const selection =
                    typeof window !== 'undefined' && typeof window.getSelection === 'function'
                      ? window.getSelection()
                      : null;
                  const selectedText = selection && !selection.isCollapsed ? selection.toString().trim() : '';
                  const sourceExcerpt = selectedText ? captureSelectedMessageExcerpt() : undefined;
                  if (selectedText) selection?.removeAllRanges();
                  triggerSideQuestion(targetSessionId, selectedText || undefined, sourceExcerpt);
                },
              };
            },
          }),
        `${PLUGIN_ID}: shortcut`,
      );
    });
  }
}
