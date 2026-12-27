import { describe, expect, it } from 'vitest';
import { buildPlayerScorecard } from '../src/lib/player-scorecard.js';

const ball = (runs: number, ballNumber: number, extras: string | null = null, wickets = 0, overNumber = 1) =>
  ({ runs, ballNumber, extras, wickets, overNumber });

describe('tracked player scorecard', () => {
  it('rotates on odd runs and replaces the dismissed striker', () => {
    const card = buildPlayerScorecard(1, 2, [ball(1, 1), ball(0, 2, null, 1)], 2);
    expect(card.striker?.name).toBe('Kabir Rao');
    expect(card.nonStriker?.name).toBe('Arjun Mehta');
    expect(card.batters.find(b => b.name === 'Dev Sharma')?.out).toBe(true);
    expect(card.bowler?.wickets).toBe(1);
  });

  it('changes ends and bowler after six legal balls', () => {
    const deliveries = Array.from({ length: 6 }, (_, i) => ball(0, i + 1));
    const card = buildPlayerScorecard(2, 6, deliveries, 6);
    expect(card.battingTeam).toBe('Australia');
    expect(card.bowlingTeam).toBe('India');
    expect(card.striker?.name).toBe('Liam Brooks');
    expect(card.bowler?.name).toBe('Neel Kapoor');
    const next = buildPlayerScorecard(2, 7, [...deliveries, ball(4, 1, null, 0, 2)], 7);
    expect(next.striker).toMatchObject({ name: 'Liam Brooks', runs: 4, fours: 1 });
    expect(next.bowler).toMatchObject({ legalBalls: 1, runs: 4, economy: 24 });
  });

  it('accounts for extras without consuming a legal ball', () => {
    const card = buildPlayerScorecard(1, 1, [ball(0, 1, 'wide'), ball(6, 1, 'noball'), ball(1, 1, 'bye')], 3);
    expect(card.bowler).toMatchObject({ legalBalls: 1, runs: 8 });
    expect(card.batters.find(b => b.name === 'Arjun Mehta')).toMatchObject({ runs: 6, balls: 2, sixes: 1 });
    expect(card.striker?.name).toBe('Dev Sharma');
  });

  it('returns no active players after the innings ends', () => {
    const card = buildPlayerScorecard(1, 120, [], 20, true);
    expect(card.striker).toBeNull();
    expect(card.bowler).toBeNull();
  });

  it('reconstructs identical figures from the same recorded deliveries', () => {
    const deliveries = [ball(4, 1), ball(1, 2), ball(0, 3, null, 1)];
    expect(buildPlayerScorecard(1, 3, deliveries, 3)).toEqual(buildPlayerScorecard(1, 3, deliveries, 3));
  });
});
