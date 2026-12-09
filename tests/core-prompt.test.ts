import { describe, expect, test } from 'vitest';
import {
  buildSideQuestionPrompt,
  extractLocalWindow,
  formatUserTurn,
  MAX_EXCERPT_CHARS,
  MAX_HISTORY_MESSAGES,
  MAX_QUOTE_CHARS,
} from '../src/core/prompt.js';
import { selectLocalAnchor, type RecordedTurn } from '../src/host/session.js';

describe('core bounded-context prompt', () => {
  test('extractLocalWindow centers around quote and caps long text without stuffing full content', () => {
    const prefix = 'A'.repeat(2500);
    const quote = 'React double-buffer alternate fiber';
    const suffix = 'Z'.repeat(2500);
    const huge = `${prefix} ${quote} ${suffix}`;

    const windowText = extractLocalWindow(huge, quote, MAX_EXCERPT_CHARS);
    expect(windowText).toContain(quote);
    expect(windowText.length).toBeLessThanOrEqual(MAX_EXCERPT_CHARS + 2);
    expect(windowText.startsWith('…')).toBe(true);
    expect(windowText.endsWith('…')).toBe(true);
  });

  test('buildSideQuestionPrompt sets isolated boundary and omits redundant excerpt equal to quote', () => {
    const prompt = buildSideQuestionPrompt({
      question: 'Why does alternate exist?',
      quote: 'React alternate fiber',
      anchor: {
        excerpt: 'React alternate fiber',
      },
    });

    expect(prompt.system).toContain('Do not continue the parent task');
    expect(prompt.system).not.toContain('Surrounding message excerpt:');
    expect(prompt.messages).toHaveLength(1);
    expect(prompt.messages[0]?.role).toBe('user');
    expect(prompt.messages[0]?.content[0]?.text).toBe(
      formatUserTurn('Why does alternate exist?', 'React alternate fiber'),
    );
  });

  test('buildSideQuestionPrompt caps side-thread history and keeps quote length bounded', () => {
    const longQuote = 'q'.repeat(MAX_QUOTE_CHARS + 500);
    const history = Array.from({ length: 14 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      text: `turn-${i}`,
    }));

    const prompt = buildSideQuestionPrompt({
      question: 'Explain briefly',
      quote: longQuote,
      history,
    });

    expect(prompt.messages).toHaveLength(MAX_HISTORY_MESSAGES + 1);
    expect(prompt.messages[0]?.content[0]?.text).toBe('turn-6');
    const latest = prompt.messages.at(-1)?.content[0]?.text ?? '';
    expect(latest.length).toBeLessThan(MAX_QUOTE_CHARS + 80);
  });

  test('selectLocalAnchor picks ONLY the single matching turn and ignores unrelated parent turns', () => {
    const turns: RecordedTurn[] = [
      { turn: 1, userText: 'Unrelated turn 1', assistantText: 'Secret old history 1' },
      { turn: 2, userText: 'How does React fiber work?', assistantText: 'React uses an alternate fiber pointer for double buffering.' },
      { turn: 3, userText: 'Now fix CSS bug', assistantText: 'Updated padding in styles.ts' },
    ];

    const anchor = selectLocalAnchor(turns, 'alternate fiber pointer');
    expect(anchor.excerpt).toContain('alternate fiber pointer');
    expect(anchor.turnUserPrompt).toBe('How does React fiber work?');
    expect(anchor.excerpt).not.toContain('Secret old history 1');
    expect(anchor.excerpt).not.toContain('Updated padding');
  });
});
