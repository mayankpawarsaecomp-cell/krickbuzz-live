import { describe, expect, it } from 'vitest';
import { generateFallbackCommentary } from '../src/lib/commentary.js';

describe('Fallback cricket commentary', () => {
  it('describes a wicket', () => {
    expect(generateFallbackCommentary({
      runs: 0, wickets: 1, extras: null,
    })).toContain('Wicket!');
  });

  it('describes a wide', () => {
    expect(generateFallbackCommentary({
      runs: 0, wickets: 0, extras: 'wide',
    })).toContain('Wide ball');
  });

  it('describes a no-ball', () => {
    expect(generateFallbackCommentary({
      runs: 2, wickets: 0, extras: 'noball',
    })).toContain('3 run(s)');
  });

  it('describes a dot ball', () => {
    expect(generateFallbackCommentary({
      runs: 0, wickets: 0, extras: null,
    })).toContain('No runs');
  });

  it('describes a four', () => {
    expect(generateFallbackCommentary({
      runs: 4, wickets: 0, extras: null,
    })).toContain('Four');
  });

  it('describes a six', () => {
    expect(generateFallbackCommentary({
      runs: 6, wickets: 0, extras: null,
    })).toContain('Six');
  });

  it('describes other run totals', () => {
    expect(generateFallbackCommentary({
      runs: 2, wickets: 0, extras: null,
    })).toContain('2 run(s)');
  });
});
