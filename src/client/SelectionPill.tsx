import { useCallback, useEffect } from 'react';
import type { Translate } from './locale.js';

export interface SelectionSessionState {
  removed?: boolean;
  subagent?: null | { address?: { mode?: string } };
}

export interface SelectionPillProps {
  sessionId: string;
  dismiss: () => void;
  readText: () => string | null;
  clearSelection: () => void;
  inputActions?: {
    insertQuote?(text: string): boolean;
  };
  useSession?: <T>(selector: (session: SelectionSessionState) => T) => T;
  onSideQuestion: (sessionId: string, quote: string, sourceExcerpt?: string) => void;
  t: Translate;
}

const MAX_DOM_EXCERPT_CHARS = 6000;

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
}

/**
 * Capture ONLY the single message node containing the current selection so the
 * host can extract a bounded local window around the quote without ever reading
 * the full conversation transcript.
 */
export function captureSelectedMessageExcerpt(): string | undefined {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return undefined;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return undefined;
  const node = selection.anchorNode;
  const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement ?? null;
  const source = element?.closest?.('[data-text-interaction-source]');
  const text = source?.textContent?.trim();
  if (!text) return undefined;
  return text.length > MAX_DOM_EXCERPT_CHARS ? text.slice(0, MAX_DOM_EXCERPT_CHARS) : text;
}

export function SelectionPill({
  sessionId,
  dismiss,
  readText,
  clearSelection,
  inputActions,
  useSession,
  onSideQuestion,
  t,
}: SelectionPillProps) {
  const canQuote = useSession
    ? useSession((s) => !s.removed && (s.subagent === null || s.subagent?.address?.mode === 'continuable'))
    : true;
  const removed = useSession ? useSession((s) => Boolean(s.removed)) : false;
  const showQuote = canQuote && typeof inputActions?.insertQuote === 'function';

  useEffect(() => {
    if (removed) dismiss();
  }, [removed, dismiss]);

  const handleQuote = useCallback(() => {
    const text = readText();
    if (text === null) {
      dismiss();
      return;
    }
    if (!inputActions?.insertQuote?.(text)) return;
    clearSelection();
    dismiss();
  }, [readText, inputActions, clearSelection, dismiss]);

  const handleSideQuestion = useCallback(() => {
    const text = readText();
    if (text === null) {
      dismiss();
      return;
    }
    const sourceExcerpt = captureSelectedMessageExcerpt();
    clearSelection();
    dismiss();
    onSideQuestion(sessionId, text, sourceExcerpt);
  }, [readText, clearSelection, dismiss, onSideQuestion, sessionId]);

  useEffect(() => {
    if (removed || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey) return;
      const primary = isMacPlatform() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      if (!primary) return;
      if (event.code === 'KeyE') {
        event.preventDefault();
        event.stopPropagation();
        handleSideQuestion();
      } else if (event.code === 'KeyL' && showQuote) {
        event.preventDefault();
        event.stopPropagation();
        handleQuote();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [removed, showQuote, handleQuote, handleSideQuestion]);

  if (removed) return null;

  const mac = isMacPlatform();
  const quoteShortcut = mac ? '⌘L' : 'Ctrl+L';
  const sideShortcut = mac ? '⌘E' : 'Ctrl+E';

  return (
    <div className="dsq-pill" role="toolbar" data-dsh-side-question-pill="">
      {showQuote && (
        <>
          <button
            type="button"
            className="dsq-pill-btn"
            aria-label={t('pill.quote')}
            data-action="quote"
            onPointerDown={(event) => event.preventDefault()}
            onClick={handleQuote}
          >
            <span>{t('pill.quote')}</span>
            <span className="dsq-pill-kbd" aria-hidden="true">{quoteShortcut}</span>
          </button>
          <span className="dsq-pill-sep" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="dsq-pill-btn"
        aria-label={t('pill.sideQuestion')}
        data-action="side-question"
        onPointerDown={(event) => event.preventDefault()}
        onClick={handleSideQuestion}
      >
        <span>{t('pill.sideQuestion')}</span>
        <span className="dsq-pill-kbd" aria-hidden="true">{sideShortcut}</span>
      </button>
    </div>
  );
}
