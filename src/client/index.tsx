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
const HIDDEN_ROWS_STYLE_TAG_ID = `${PLUGIN_ID}/hidden-rows`;
const ACTIVE_SESSIONS_STORAGE_KEY = 'dsh.sideQuestion.activeSessions';
const BRIDGE_HOLD_TIMEOUT_MS = 3000;
const ARCHIVE_CONFIRM_TIMEOUT_MS = 250;
const RELOAD_RECONCILE_DELAY_MS = 1500;
const MAX_PERSISTED_ACTIVE_SESSIONS = 32;

type Dispose = () => void;

interface ObservableLike<T> {
  getSnapshot(): T;
  subscribe?(listener: () => void): Dispose;
}

interface SessionSummaryLike {
  cwd?: string;
  blank?: boolean;
  running?: boolean;
  removed?: boolean;
  archived?: boolean;
}

interface SessionListSnapshot {
  byId?: Record<string, SessionSummaryLike | undefined>;
}

interface WorkspaceViewLike {
  readonly workspaceId: string;
  readonly path?: string;
  readonly sessionIds?: readonly string[];
}

interface WorkspaceListSnapshot {
  readonly items?: readonly WorkspaceViewLike[];
  readonly archivedSessionIds?: readonly string[];
  readonly phase?: string;
}

export interface WorkspacesServiceLike {
  readonly list?: ObservableLike<WorkspaceListSnapshot>;
  archiveSession?(sessionId: string, options?: { readonly stopActivity?: boolean }): Promise<void>;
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
  create(opts?: { workspaceId?: string; cwd?: string }): Promise<string>;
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
  workspaces?: WorkspacesServiceLike;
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
  inject?(
    services: readonly string[],
    callback: (scope: ClientContext & { shortcuts?: ShortcutRegistry; workspaces?: WorkspacesServiceLike }) => void,
  ): void;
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

export function buildHiddenRowsCss(sessionIds: Iterable<string>): string {
  const rules: string[] = [];
  for (const id of sessionIds) {
    const trimmed = id.trim();
    if (!trimmed) continue;
    rules.push(`[data-row-key=${JSON.stringify(`session:${trimmed}`)}] { display: none !important; }`);
  }
  return rules.join('\n');
}

function normalizePathForMatch(value: string | undefined): string {
  if (!value) return '';
  return value.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
}

export function resolveParentWorkspaceId(
  parentSessionId: string,
  parentCwd: string | undefined,
  workspaces: WorkspacesServiceLike | undefined,
): string | undefined {
  const items = workspaces?.list?.getSnapshot?.()?.items;
  if (!items || items.length === 0) return undefined;
  const byMembership = items.find((workspace) => workspace.sessionIds?.includes(parentSessionId));
  if (byMembership?.workspaceId) return byMembership.workspaceId;
  const normalizedCwd = normalizePathForMatch(parentCwd);
  if (!normalizedCwd) return undefined;
  const byPath = items.find((workspace) => normalizePathForMatch(workspace.path) === normalizedCwd);
  return byPath?.workspaceId;
}

function readPersistedActiveSideSessions(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ACTIVE_SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(-MAX_PERSISTED_ACTIVE_SESSIONS);
  } catch {
    return [];
  }
}

function writePersistedActiveSideSessions(ids: Iterable<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const list = [...ids].filter((id) => id.trim().length > 0).slice(-MAX_PERSISTED_ACTIVE_SESSIONS);
    if (list.length === 0) {
      localStorage.removeItem(ACTIVE_SESSIONS_STORAGE_KEY);
    } else {
      localStorage.setItem(ACTIVE_SESSIONS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore storage quota or sandbox restrictions.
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

  const hiddenSideSessions = new Set<string>(readPersistedActiveSideSessions());
  let hiddenStyleTag: HTMLStyleElement | null = null;
  const syncHiddenRowsStyle = () => {
    if (typeof document === 'undefined') return;
    if (!hiddenStyleTag) {
      hiddenStyleTag =
        document.querySelector<HTMLStyleElement>(
          `style[data-plugin-css=${JSON.stringify(HIDDEN_ROWS_STYLE_TAG_ID)}]`,
        ) ?? document.createElement('style');
      hiddenStyleTag.dataset.plugin = PLUGIN_ID;
      hiddenStyleTag.dataset.pluginCss = HIDDEN_ROWS_STYLE_TAG_ID;
      if (!hiddenStyleTag.isConnected) {
        document.head.append(hiddenStyleTag);
      }
    }
    hiddenStyleTag.textContent = buildHiddenRowsCss(hiddenSideSessions);
  };

  ctx.effect(() => {
    syncHiddenRowsStyle();
    return () => {
      hiddenStyleTag?.remove();
      hiddenStyleTag = null;
    };
  }, `${PLUGIN_ID}: hidden rows style`);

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
  const closeWatchers = new Map<string, Dispose>();
  const finalizingSessions = new Set<string>();
  let injectedWorkspaces: WorkspacesServiceLike | undefined;
  let disposed = false;

  const getWorkspaces = (): WorkspacesServiceLike | undefined => injectedWorkspaces ?? ctx.workspaces;

  const trackHiddenSession = (sideSessionId: string) => {
    if (!sideSessionId) return;
    if (!hiddenSideSessions.has(sideSessionId)) {
      hiddenSideSessions.add(sideSessionId);
      writePersistedActiveSideSessions(hiddenSideSessions);
    }
    syncHiddenRowsStyle();
  };

  const untrackHiddenSession = (sideSessionId: string) => {
    if (hiddenSideSessions.delete(sideSessionId)) {
      writePersistedActiveSideSessions(hiddenSideSessions);
      syncHiddenRowsStyle();
    }
  };

  const clearParentMappingFor = (sideSessionId: string) => {
    for (const [parentId, mappedSideId] of activeSideSessions) {
      if (mappedSideId === sideSessionId) {
        activeSideSessions.delete(parentId);
      }
    }
  };

  const unhideAfterArchived = (sideSessionId: string) => {
    if (disposed) return;
    const workspaces = getWorkspaces();
    const isArchivedNow = () =>
      Boolean(workspaces?.list?.getSnapshot?.()?.archivedSessionIds?.includes(sideSessionId));
    if (isArchivedNow()) {
      scheduleFrame(() => {
        if (!disposed) untrackHiddenSession(sideSessionId);
      });
      return;
    }

    let settled = false;
    let unsubscribe: Dispose | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (settled) return;
      settled = true;
      activeReleases.delete(finish);
      unsubscribe?.();
      if (timer !== undefined) clearTimeout(timer);
      scheduleFrame(() => {
        if (!disposed) untrackHiddenSession(sideSessionId);
      });
    };

    activeReleases.add(finish);
    if (typeof workspaces?.list?.subscribe === 'function') {
      unsubscribe = workspaces.list.subscribe(() => {
        if (isArchivedNow()) finish();
      });
    }
    if (isArchivedNow()) {
      finish();
    } else {
      timer = setTimeout(finish, ARCHIVE_CONFIRM_TIMEOUT_MS);
    }
  };

  const finalizeClosedSideSession = async (sideSessionId: string): Promise<void> => {
    if (disposed || finalizingSessions.has(sideSessionId)) return;
    finalizingSessions.add(sideSessionId);
    try {
      clearParentMappingFor(sideSessionId);
      const workspaces = getWorkspaces();
      const wsSnap = workspaces?.list?.getSnapshot?.();
      if (wsSnap?.archivedSessionIds?.includes(sideSessionId)) {
        unhideAfterArchived(sideSessionId);
        return;
      }

      const summary = ctx.sessions.list?.getSnapshot?.()?.byId?.[sideSessionId];
      // Blank sessions that never ran a turn are already hidden natively by DSH
      // and may not be materialized on disk; skip archiving to avoid empty noise.
      if (summary?.blank === true && !summary.running) {
        untrackHiddenSession(sideSessionId);
        return;
      }

      if (typeof workspaces?.archiveSession === 'function') {
        try {
          await workspaces.archiveSession(sideSessionId, { stopActivity: true });
          unhideAfterArchived(sideSessionId);
          return;
        } catch {
          // Session may be unmaterialized/unknown or already removed; safely release hide rule.
        }
      }
      untrackHiddenSession(sideSessionId);
    } finally {
      finalizingSessions.delete(sideSessionId);
    }
  };

  const watchSideSessionClose = (sideSessionId: string, initiallyRetainedBySidebar = false): void => {
    if (closeWatchers.has(sideSessionId)) return;
    const retainStore = ctx.sessions.retainInfo?.(sideSessionId);
    if (!retainStore) return;

    let sawSidebarRetain = initiallyRetainedBySidebar;
    let closed = false;
    let unsubscribe: Dispose | undefined;

    const disposeWatcher = () => {
      if (closed) return;
      closed = true;
      closeWatchers.delete(sideSessionId);
      activeReleases.delete(disposeWatcher);
      unsubscribe?.();
    };

    const check = () => {
      if (closed || disposed) return;
      const info = retainStore.getSnapshot();
      const sidebarCount = info?.retainedBy?.sidebarChat ?? 0;
      if (sidebarCount > 0) {
        sawSidebarRetain = true;
        return;
      }
      if (sawSidebarRetain && sidebarCount === 0) {
        disposeWatcher();
        void finalizeClosedSideSession(sideSessionId);
      }
    };

    closeWatchers.set(sideSessionId, disposeWatcher);
    activeReleases.add(disposeWatcher);
    if (typeof retainStore.subscribe === 'function') {
      unsubscribe = retainStore.subscribe(check);
    }
    check();
  };

  let reconciliationStarted = false;
  const schedulePersistedReconciliation = () => {
    if (disposed || reconciliationStarted || hiddenSideSessions.size === 0) return;
    reconciliationStarted = true;
    const reconcileNow = () => {
      if (disposed) return;
      for (const sessionId of [...hiddenSideSessions]) {
        const sidebarCount = ctx.sessions.retainInfo?.(sessionId)?.getSnapshot?.()?.retainedBy?.sidebarChat ?? 0;
        if (sidebarCount > 0) {
          watchSideSessionClose(sessionId, true);
        } else {
          void finalizeClosedSideSession(sessionId);
        }
      }
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: Dispose | undefined;
    let settled = false;

    const cleanup = () => {
      if (settled) return;
      settled = true;
      activeReleases.delete(cleanup);
      unsubscribe?.();
      if (timer !== undefined) clearTimeout(timer);
    };

    const armTimer = () => {
      if (settled || timer !== undefined) return;
      unsubscribe?.();
      unsubscribe = undefined;
      timer = setTimeout(() => {
        cleanup();
        reconcileNow();
      }, RELOAD_RECONCILE_DELAY_MS);
    };

    activeReleases.add(cleanup);
    const workspaces = getWorkspaces();
    const phase = workspaces?.list?.getSnapshot?.()?.phase;
    if (!workspaces?.list || phase === undefined || phase === 'ready') {
      armTimer();
    } else if (typeof workspaces.list.subscribe === 'function') {
      unsubscribe = workspaces.list.subscribe(() => {
        if (workspaces.list?.getSnapshot?.()?.phase === 'ready') {
          armTimer();
        }
      });
    } else {
      armTimer();
    }
  };

  if (typeof ctx.inject === 'function') {
    ctx.inject(['workspaces'], (scope) => {
      injectedWorkspaces = scope.workspaces;
      schedulePersistedReconciliation();
      scope.effect(() => () => {
        if (injectedWorkspaces === scope.workspaces) {
          injectedWorkspaces = undefined;
        }
      });
    });
  }
  if (ctx.workspaces) {
    schedulePersistedReconciliation();
  }

  ctx.effect(
    () => () => {
      disposed = true;
      for (const release of [...activeReleases]) release();
      activeReleases.clear();
      closeWatchers.clear();
      activeSideSessions.clear();
      pendingOpens.clear();
      finalizingSessions.clear();
    },
    `${PLUGIN_ID}: lifecycle`,
  );

  const isOpenSideSession = (sideSessionId: string): boolean => {
    const summary = ctx.sessions.list?.getSnapshot?.()?.byId?.[sideSessionId];
    if (summary?.removed || summary?.archived) return false;
    if (getWorkspaces()?.list?.getSnapshot?.()?.archivedSessionIds?.includes(sideSessionId)) return false;
    const retain = ctx.sessions.retainInfo?.(sideSessionId)?.getSnapshot?.();
    if (!retain) return false;
    return retain.referenceCount > 0;
  };

  const holdUntilSidebarTakesOver = (sideSessionId: string, tempRef: SessionReferenceLike, onMounted: () => void) => {
    let released = false;
    let handedOver = false;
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
        handedOver = true;
        scheduleFrame(onMounted);
        cleanup();
      }
    };

    if (typeof retainStore?.subscribe === 'function') {
      unsubscribe = retainStore.subscribe(check);
    }
    check();
    if (!released) {
      timer = setTimeout(() => {
        cleanup();
        if (!handedOver && !disposed) {
          closeWatchers.get(sideSessionId)?.();
          void finalizeClosedSideSession(sideSessionId);
        }
      }, BRIDGE_HOLD_TIMEOUT_MS);
    }
  };

  const openSideQuestion = async (parentSessionId: string, quote?: string, sourceExcerpt?: string): Promise<void> => {
    const cleanQuote = quote?.trim() ?? '';
    const existing = activeSideSessions.get(parentSessionId);
    let sideSessionId = existing && isOpenSideSession(existing) ? existing : undefined;
    let createdFresh = false;

    if (!sideSessionId) {
      const parentCwd = ctx.sessions.list?.getSnapshot?.()?.byId?.[parentSessionId]?.cwd;
      const parentWorkspaceId = resolveParentWorkspaceId(parentSessionId, parentCwd, getWorkspaces());
      // Attach to the parent's workspace so the session never creates an "Ungrouped"
      // folder in the left sidebar; keep its row hidden while active and auto-archive on close.
      sideSessionId = await ctx.sessions.create(
        parentWorkspaceId ? { workspaceId: parentWorkspaceId } : parentCwd ? { cwd: parentCwd } : {},
      );
      createdFresh = true;
      activeSideSessions.set(parentSessionId, sideSessionId);
      trackHiddenSession(sideSessionId);
      watchSideSessionClose(sideSessionId, false);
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
      if (createdFresh) {
        closeWatchers.get(sideSessionId)?.();
        void finalizeClosedSideSession(sideSessionId);
      }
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
