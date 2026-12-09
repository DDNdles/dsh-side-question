import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  IconCheckOutlineRegular,
  IconCopyOutlineRegular,
  IconQuestionOutlineRegular,
  IconSendOutlineRegular,
  IconStopFillRegular,
  IconTrashOutlineRegular,
  MarkdownText,
  QuotePreview,
} from '@deepseek-ai/dsh-client-ui-primitives';
import type { SideQuestionMessage } from '../core/types.js';
import type { Translate } from './locale.js';
import { rpc, type RpcContext } from './rpc.js';
import type { SideQuestionStore } from './store.js';

export interface SideQuestionPanelProps {
  sessionId: string;
  ctx: RpcContext;
  store: SideQuestionStore;
  t: Translate;
}

function makeTurnId(): string {
  return `sq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function SideQuestionPanel({ sessionId, ctx, store, t }: SideQuestionPanelProps) {
  const thread = useSyncExternalStore(
    (listener) => store.subscribe(sessionId, listener),
    () => store.getSnapshot(sessionId),
    () => store.getSnapshot(sessionId),
  );

  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);

  const isStreaming = thread.activeRequestId !== null || thread.turns.some((item) => item.streaming);

  const markdownLabels = useMemo(
    () => ({
      code: {
        copyLabel: t('panel.copy'),
        copiedLabel: t('panel.copied'),
      },
      footnotes: 'Footnotes',
    }),
    [t],
  );

  useEffect(() => {
    if (thread.focusNonce > 0) {
      textareaRef.current?.focus();
    }
  }, [thread.focusNonce]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [thread.turns.length, thread.turns.at(-1)?.answer.length]);

  useEffect(() => () => {
    pollAbortRef.current?.abort();
  }, []);

  const resizeTextarea = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, []);

  const handleStop = useCallback(async () => {
    pollAbortRef.current?.abort();
    const requestId = store.getSnapshot(sessionId).activeRequestId;
    if (!requestId) return;
    await rpc(ctx, 'cancel', { requestId }).catch(() => undefined);
  }, [ctx, sessionId, store]);

  const handleClear = useCallback(async () => {
    await handleStop();
    store.clearThread(sessionId);
    setDraft('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }, [handleStop, sessionId, store]);

  const handleSend = useCallback(async () => {
    const question = draft.trim();
    if (!question || isStreaming) return;

    const current = store.getSnapshot(sessionId);
    const quote = current.pendingQuote ?? undefined;
    const sourceExcerpt = current.pendingExcerpt ?? undefined;

    // Build history exclusively from THIS side thread (never parent conversation history)
    const history: SideQuestionMessage[] = [];
    for (const item of current.turns) {
      if (item.streaming) continue;
      history.push({ role: 'user', text: item.question, ...(item.quote ? { quote: item.quote } : {}) });
      if (item.answer.trim()) {
        history.push({ role: 'assistant', text: item.answer });
      }
    }

    const turnId = makeTurnId();
    store.beginTurn(sessionId, {
      id: turnId,
      question,
      quote,
      answer: '',
      streaming: true,
    });
    setDraft('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    const abort = new AbortController();
    pollAbortRef.current = abort;

    try {
      const started = await rpc(
        ctx,
        'start',
        { sessionId, question, quote, sourceExcerpt, history },
        abort.signal,
      );
      store.setActiveRequest(sessionId, started.requestId);

      let offset = 0;
      while (!abort.signal.aborted) {
        const chunk = await rpc(
          ctx,
          'poll',
          { requestId: started.requestId, offset },
          abort.signal,
        );
        if (chunk.delta) {
          store.appendAnswer(sessionId, turnId, chunk.delta);
        }
        offset = chunk.offset;
        if (chunk.done) {
          store.finishTurn(sessionId, turnId, {
            aborted: chunk.aborted,
            error: chunk.error,
          });
          return;
        }
      }
      store.finishTurn(sessionId, turnId, { aborted: true });
    } catch (error) {
      if (abort.signal.aborted) {
        store.finishTurn(sessionId, turnId, { aborted: true });
      } else {
        const message = error instanceof Error && error.message ? error.message : t('panel.errorFallback');
        store.finishTurn(sessionId, turnId, { error: message });
      }
    } finally {
      if (pollAbortRef.current === abort) pollAbortRef.current = null;
    }
  }, [ctx, draft, isStreaming, sessionId, store, t]);

  const handleCopy = useCallback((turnId: string, text: string) => {
    if (!text) return;
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(turnId);
      setTimeout(() => {
        setCopiedId((prev) => (prev === turnId ? null : prev));
      }, 1500);
    }).catch(() => undefined);
  }, []);

  return (
    <div className="dsq-panel" data-dsh-side-question-panel="">
      <div className="dsq-header">
        <span className="dsq-header-title">
          <IconQuestionOutlineRegular size={15} className="dsq-header-icon" aria-hidden="true" />
          <span>{t('tab.title')}</span>
        </span>
        {(thread.turns.length > 0 || thread.pendingQuote !== null) && (
          <button
            type="button"
            className="dsq-clear-btn"
            onClick={() => void handleClear()}
            aria-label={t('panel.clear')}
          >
            <IconTrashOutlineRegular size={13} aria-hidden="true" />
            <span>{t('panel.clear')}</span>
          </button>
        )}
      </div>

      <div className="dsq-messages" ref={scrollRef}>
        {thread.turns.length === 0 ? (
          <div className="dsq-empty">
            <IconQuestionOutlineRegular size={22} className="dsq-empty-icon" aria-hidden="true" />
            <div className="dsq-empty-title">{t('panel.emptyTitle')}</div>
            <div className="dsq-empty-hint">{t('panel.emptyHint')}</div>
          </div>
        ) : (
          thread.turns.map((turn) => (
            <div className="dsq-turn" key={turn.id} data-side-turn={turn.id}>
              <div className="dsq-user-wrap">
                <div className="dsq-user-bubble">
                  {turn.quote && <QuotePreview text={turn.quote} />}
                  <div className="dsq-user-text">{turn.question}</div>
                </div>
              </div>
              <div className="dsq-assistant-wrap">
                {turn.answer ? (
                  <div className="dsq-assistant-body">
                    <MarkdownText
                      text={turn.answer}
                      streaming={turn.streaming}
                      variant="compact"
                      labels={markdownLabels}
                    />
                  </div>
                ) : turn.streaming ? (
                  <div className="dsq-status">{t('panel.thinking')}</div>
                ) : null}
                {turn.aborted && <div className="dsq-status">{t('panel.aborted')}</div>}
                {turn.error && <div className="dsq-error">{turn.error}</div>}
                {!turn.streaming && turn.answer && (
                  <div className="dsq-assistant-actions">
                    <button
                      type="button"
                      className="dsq-icon-btn"
                      onClick={() => handleCopy(turn.id, turn.answer)}
                      aria-label={copiedId === turn.id ? t('panel.copied') : t('panel.copy')}
                    >
                      {copiedId === turn.id
                        ? <IconCheckOutlineRegular size={13} aria-hidden="true" />
                        : <IconCopyOutlineRegular size={13} aria-hidden="true" />}
                      <span>{copiedId === turn.id ? t('panel.copied') : t('panel.copy')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="dsq-composer-wrap">
        <div className="dsq-composer">
          {thread.pendingQuote && (
            <div className="dsq-quote-tray" data-side-quote-tray="">
              <QuotePreview
                text={thread.pendingQuote}
                removal={{
                  label: t('panel.removeQuote'),
                  onRemove: () => store.clearQuote(sessionId),
                }}
              />
            </div>
          )}
          <div className="dsq-input-row">
            <textarea
              ref={textareaRef}
              className="dsq-textarea"
              rows={1}
              value={draft}
              placeholder={thread.pendingQuote ? t('panel.placeholder') : t('panel.placeholderNoQuote')}
              onChange={(event) => {
                setDraft(event.target.value);
                resizeTextarea(event.target);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void handleSend();
                }
              }}
            />
            {isStreaming ? (
              <button
                type="button"
                className="dsq-send-btn dsq-stop-btn"
                aria-label={t('panel.stop')}
                onClick={() => void handleStop()}
              >
                <IconStopFillRegular size={13} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="dsq-send-btn"
                aria-label={t('panel.send')}
                disabled={!draft.trim()}
                onClick={() => void handleSend()}
              >
                <IconSendOutlineRegular size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
