import type { LocalAnchor } from './types.js';

export const MAX_LOCAL_EXCERPT_CHARS = 1600;
export const MAX_USER_PROMPT_CHARS = 400;
export const MAX_ANCHORS_PER_SESSION = 4;

function normalizeWhitespace(value: string): string {
  return value.replace(/\r\n?/gu, '\n').trim();
}

export function truncateText(value: string, maxChars: number): string {
  const normalized = normalizeWhitespace(value);
  if (normalized.length <= maxChars) return normalized;
  if (maxChars <= 1) return normalized.slice(0, maxChars);
  return `${normalized.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Extract a strictly bounded local window around the quoted substring.
 * Prevents stuffing full multi-turn conversation history into side questions.
 */
export function extractLocalWindow(
  source: string,
  quote?: string,
  maxChars: number = MAX_LOCAL_EXCERPT_CHARS,
): string {
  const text = normalizeWhitespace(source);
  if (!text) return '';
  if (text.length <= maxChars) return text;

  const needle = quote ? normalizeWhitespace(quote) : '';
  if (!needle) return truncateText(text, maxChars);

  const probe = needle.slice(0, Math.min(needle.length, 160));
  const idx = text.indexOf(probe);
  if (idx < 0) return truncateText(text, maxChars);

  const matchEnd = Math.min(text.length, idx + needle.length);
  const matchLen = matchEnd - idx;
  if (matchLen >= maxChars) {
    return truncateText(text.slice(idx, matchEnd), maxChars);
  }

  const remaining = maxChars - matchLen;
  const beforeBudget = Math.floor(remaining * 0.45);
  const afterBudget = remaining - beforeBudget;
  const start = Math.max(0, idx - beforeBudget);
  const end = Math.min(text.length, matchEnd + afterBudget);

  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

/**
 * Build the compact system-prompt addendum attached ONLY to side-question sessions.
 * Uses a ZCode-inspired read-only boundary plus strictly bounded local excerpts
 * (never the full parent conversation transcript).
 */
export function buildSideQuestionSystemSection(anchors: readonly LocalAnchor[]): string {
  const valid = anchors
    .map((anchor) => ({
      excerpt: truncateText(anchor.excerpt, MAX_LOCAL_EXCERPT_CHARS),
      userPrompt: anchor.userPrompt ? truncateText(anchor.userPrompt, MAX_USER_PROMPT_CHARS) : undefined,
    }))
    .filter((anchor) => anchor.excerpt.length > 0)
    .slice(-MAX_ANCHORS_PER_SESSION);

  if (valid.length === 0) return '';

  const lines: string[] = [
    '<side-question-context>',
    'This conversation is a focused side-question thread opened from a selected excerpt in another conversation.',
    'Only the quoted text and the bounded local excerpt(s) below are provided — full parent conversation history is intentionally omitted.',
    'Answer concisely and directly in the user\'s language. Do not modify files or make workspace changes unless explicitly asked. Do not invent omitted conversation details.',
  ];

  valid.forEach((anchor, index) => {
    lines.push('');
    lines.push(valid.length === 1 ? 'Local excerpt around the quoted text:' : `Local excerpt ${index + 1}:`);
    if (anchor.userPrompt) {
      lines.push(`Related user question from that turn: ${anchor.userPrompt}`);
    }
    lines.push('"""');
    lines.push(anchor.excerpt);
    lines.push('"""');
  });

  lines.push('</side-question-context>');
  return lines.join('\n');
}
