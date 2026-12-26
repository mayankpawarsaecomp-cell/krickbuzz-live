import { describe, expect, it } from 'vitest';
import {
  calculateDelivery,
  calculatePredictionPoints,
  isOverComplete,
} from '../src/lib/cricket.js';

describe('Cricket scoring rules', () => {
  it('counts a normal delivery as legal', () => {
    expect(calculateDelivery(4, null)).toEqual({
      totalRuns: 4,
      legalBalls: 1,
    });
  });

  it('counts a wide as one extra run and no legal ball', () => {
    expect(calculateDelivery(0, 'wide')).toEqual({
      totalRuns: 1,
      legalBalls: 0,
    });
  });

  it('counts a no-ball penalty and no legal ball', () => {
    expect(calculateDelivery(2, 'noball')).toEqual({
      totalRuns: 3,
      legalBalls: 0,
    });
  });

  it('counts a bye as a legal delivery', () => {
    expect(calculateDelivery(1, 'bye')).toEqual({
      totalRuns: 1,
      legalBalls: 1,
    });
  });

  it('awards 10 points for an exact prediction', () => {
    expect(calculatePredictionPoints(1, 1)).toBe(10);
  });

  it('awards 3 points for an adjacent prediction', () => {
    expect(calculatePredictionPoints(0, 1)).toBe(3);
  });

  it('awards zero for the furthest incorrect prediction', () => {
    expect(calculatePredictionPoints(0, 2)).toBe(0);
  });

  it('completes an over after six legal balls', () => {
    expect(isOverComplete(6)).toBe(true);
  });

  it('does not complete an over after five legal balls', () => {
    expect(isOverComplete(5)).toBe(false);
  });

  it('does not complete an over at zero balls', () => {
    expect(isOverComplete(0)).toBe(false);
  });
});
