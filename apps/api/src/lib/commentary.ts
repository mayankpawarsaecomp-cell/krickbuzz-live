
export type CommentaryDelivery = {
  runs: number;
  wickets: number;
  extras: string | null;
  seq?: number;
  overNumber?: number;
  ballNumber?: number;
};

const choose = (options: string[], seed: number): string =>
  options[Math.abs(seed) % options.length];

export function generateFallbackCommentary(
  delivery: CommentaryDelivery,
): string {
  const { runs, wickets, extras, seq = 0 } = delivery;
  const seed = seq || runs + wickets;

  if (wickets > 0) {
    return choose([
      'Wicket! A huge breakthrough for the bowling side!',
      'Wicket! The batter is dismissed at a crucial moment!',
      'Wicket! The fielding side strikes again!',
    ], seed);
  }

  if (extras === 'wide') {
    return 'Wide ball! An extra run is awarded to the batting side.';
  }

  if (extras === 'noball') {
    return `No-ball! ${runs + 1} run(s) recorded, including the penalty.`;
  }

  if (runs === 0) {
    return choose([
      'No runs! Excellent discipline from the bowler.',
      'No runs from the delivery. The pressure continues.',
      'No runs scored. A good delivery from the bowler.',
    ], seed);
  }

  if (runs === 1) {
    return 'Single! Good running between the wickets. 1 run(s) added.';
  }

  if (runs === 2) {
    return 'Two runs! Excellent placement and running. 2 run(s) added.';
  }

  if (runs === 3) {
    return 'Three runs! Superb running between the wickets.';
  }

  if (runs === 4) {
    return 'Four! Beautifully struck to the boundary. The crowd comes alive!';
  }

  if (runs === 6) {
    return 'Six! Into the stands! What a tremendous hit!';
  }

  return `${runs} run(s) recorded from the delivery.`;
}
