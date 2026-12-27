export type CommentaryDelivery = {
  runs: number;
  wickets: number;
  extras: string | null;
};

export function generateFallbackCommentary(
  delivery: CommentaryDelivery,
): string {
  const { runs, wickets, extras } = delivery;

  if (wickets > 0) {
    return runs > 0
      ? `Wicket! ${runs} run(s) recorded on the delivery.`
      : 'Wicket! No runs recorded on the delivery.';
  }

  if (extras === 'wide') {
    return 'Wide ball. An extra run is added and the delivery does not count as legal.';
  }

  if (extras === 'noball') {
    return `No-ball. ${runs + 1} run(s) recorded, including the penalty.`;
  }

  if (runs === 0) return 'No runs from the delivery.';
  if (runs === 4) return 'Four runs recorded!';
  if (runs === 6) return 'Six runs recorded!';

  return `${runs} run(s) recorded from the delivery.`;
}
