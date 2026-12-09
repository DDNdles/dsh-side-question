import type { Session, SessionEvent, SessionId } from '@deepseek-ai/dsh-session';
import {
  extractLocalWindow,
  MAX_LOCAL_EXCERPT_CHARS,
  MAX_USER_PROMPT_CHARS,
  truncateText,
} from '../core/prompt.js';
import type { LocalAnchor } from '../core/types.js';

export type SideQuestionSession = Pick<Session, 'id'>;

export interface RecordedTurn {
  turn: number;
  userText: string;
  assistantText: string;
}

export interface SessionQuery {
  read(id: SessionId, options: { projectionMode: 'none'; signal?: AbortSignal }): Promise<{
    events: readonly SessionEvent[];
    [Symbol.dispose](): void;
  }>;
}

const MAX_STORED_TEXT = 12_000;
const MAX_RING_TURNS = 12;

function visibleText(blocks: readonly { type: string; text?: string }[], limit: number): string {
  const parts: string[] = [];
  let remaining = limit;
  for (const block of blocks) {
    if (block.type !== 'text' || typeof block.text !== 'string' || !block.text.trim()) continue;
    const part = truncateText(block.text, remaining);
    parts.push(part);
    remaining -= part.length + 1;
    if (remaining < 8) break;
  }
  return parts.join('\n');
}

export function extractUserText(event: SessionEvent<'user/message'>): string {
  const kind: string | undefined = event.data.source?.kind;
  if (event.surfaceOp !== 'append' || (kind && kind !== 'user' && kind !== 'user-question-reply')) return '';
  return visibleText(event.data.content, MAX_STORED_TEXT);
}

export function extractAssistantText(event: SessionEvent<'assistant/message'>): string {
  if (event.surfaceOp !== 'append') return '';
  return visibleText(event.data.message.content, MAX_STORED_TEXT);
}

export function appendTurnToRing(turns: readonly RecordedTurn[], next: RecordedTurn): RecordedTurn[] {
  const filtered = turns.filter((item) => item.turn !== next.turn);
  return [...filtered, next].slice(-MAX_RING_TURNS);
}

function containsQuote(haystack: string, quote: string): boolean {
  if (!haystack || !quote) return false;
  if (haystack.includes(quote)) return true;
  const probe = quote.slice(0, Math.min(72, quote.length)).trim();
  if (probe.length >= 6 && haystack.includes(probe)) return true;
  return probe.length >= 4 && haystack.toLowerCase().includes(probe.toLowerCase());
}

/**
 * Find ONLY the single turn matching `quote` (or fall back to the bounded client DOM excerpt),
 * returning a strictly bounded local window — never the full conversation.
 */
export function selectLocalAnchor(
  turns: readonly RecordedTurn[],
  quote?: string,
  clientExcerpt?: string,
): LocalAnchor | undefined {
  const cleanQuote = quote?.trim() ?? '';
  const cleanClient = clientExcerpt?.trim() ?? '';

  if (cleanQuote) {
    for (let i = turns.length - 1; i >= 0; i--) {
      const turn = turns[i];
      if (containsQuote(turn.assistantText, cleanQuote)) {
        const excerpt = extractLocalWindow(cleanClient || turn.assistantText, cleanQuote, MAX_LOCAL_EXCERPT_CHARS);
        if (!excerpt) return undefined;
        return {
          excerpt,
          userPrompt: truncateText(turn.userText, MAX_USER_PROMPT_CHARS) || undefined,
        };
      }
      if (containsQuote(turn.userText, cleanQuote)) {
        const excerpt = extractLocalWindow(cleanClient || turn.userText, cleanQuote, MAX_LOCAL_EXCERPT_CHARS);
        if (!excerpt) return undefined;
        return { excerpt };
      }
    }
    if (cleanClient) {
      const excerpt = extractLocalWindow(cleanClient, cleanQuote, MAX_LOCAL_EXCERPT_CHARS);
      return excerpt ? { excerpt } : undefined;
    }
    return undefined;
  }

  if (cleanClient) {
    const excerpt = truncateText(cleanClient, MAX_LOCAL_EXCERPT_CHARS);
    return excerpt ? { excerpt } : undefined;
  }

  const latest = turns.at(-1);
  if (!latest) return undefined;
  const excerpt = truncateText(latest.assistantText, MAX_LOCAL_EXCERPT_CHARS);
  if (!excerpt) return undefined;
  return {
    excerpt,
    userPrompt: truncateText(latest.userText, MAX_USER_PROMPT_CHARS) || undefined,
  };
}

export function extractRecentTurnsFromEvents(events: readonly SessionEvent[]): RecordedTurn[] {
  const turns: RecordedTurn[] = [];
  let current: RecordedTurn | undefined;

  for (const event of events) {
    if (event.type === 'turn/start') {
      current = { turn: event.data.turn, userText: '', assistantText: '' };
      continue;
    }
    if (!current) continue;
    if (event.type === 'user/message') {
      const text = extractUserText(event);
      if (text) current.userText = text;
    } else if (event.type === 'assistant/message' && event.data.turn === current.turn) {
      const text = extractAssistantText(event);
      if (text) current.assistantText = text;
    } else if (event.type === 'turn/end' && event.data.turn === current.turn) {
      if (current.userText || current.assistantText) {
        turns.push(current);
      }
      current = undefined;
    }
  }
  if (current && (current.userText || current.assistantText)) {
    turns.push(current);
  }
  return turns.slice(-MAX_RING_TURNS);
}

export async function queryRecentTurns(
  query: SessionQuery | undefined,
  id: string,
  signal?: AbortSignal,
): Promise<RecordedTurn[]> {
  if (typeof query?.read !== 'function') return [];
  const observation = await query.read(id as SessionId, { projectionMode: 'none', signal });
  try {
    signal?.throwIfAborted();
    return extractRecentTurnsFromEvents(observation.events);
  } finally {
    observation[Symbol.dispose]();
  }
}
