import { describe, expect, it } from 'vitest';
import {
  buildSideQuestionSystemSection,
  extractLocalWindow,
  MAX_ANCHORS_PER_SESSION,
  MAX_LOCAL_EXCERPT_CHARS,
} from '../src/core/prompt.js';

describe('core/prompt', () => {
  it('centers extractLocalWindow around the quoted phrase within maxChars', () => {
    const before = 'A'.repeat(1800);
    const needle = 'React double-buffering alternate fiber pointer';
    const after = 'Z'.repeat(1800);
    const windowText = extractLocalWindow(`${before} ${needle} ${after}`, needle, 400);

    expect(windowText).toContain(needle);
    expect(windowText.length).toBeLessThanOrEqual(402);
    expect(windowText.startsWith('…')).toBe(true);
    expect(windowText.endsWith('…')).toBe(true);
  });

  it('returns empty string when no anchors exist so normal sessions pay zero tokens', () => {
    expect(buildSideQuestionSystemSection([])).toBe('');
    expect(buildSideQuestionSystemSection([{ excerpt: '   ' }])).toBe('');
  });

  it('caps local excerpt length and number of anchors per side-question session', () => {
    const anchors = Array.from({ length: 8 }, (_, index) => ({
      excerpt: `turn-${index}: ${'x'.repeat(MAX_LOCAL_EXCERPT_CHARS + 500)}`,
      userPrompt: `prompt-${index}: ${'y'.repeat(600)}`,
    }));

    const section = buildSideQuestionSystemSection(anchors);
    expect(section).toContain('<side-question-context>');
    expect(section).toContain('</side-question-context>');
    expect(section).not.toContain('turn-0:');
    expect(section).not.toContain('turn-3:');
    expect(section).toContain(`turn-${8 - MAX_ANCHORS_PER_SESSION}:`);
    expect(section).toContain('turn-7:');
    expect(section).toContain('Do not modify files');
  });
});
