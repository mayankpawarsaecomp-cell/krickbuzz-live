export type DeliveryExtras = 'wide' | 'noball' | 'bye' | null;

export function calculateDelivery(runs: number, extras: DeliveryExtras) {
  const penaltyRuns = extras === 'wide' || extras === 'noball' ? 1 : 0;

  return {
    totalRuns: runs + penaltyRuns,
    legalBalls: extras === 'wide' || extras === 'noball' ? 0 : 1,
  };
}

export function calculatePredictionPoints(
  predictedBucket: number,
  actualBucket: number,
): number {
  const difference = Math.abs(predictedBucket - actualBucket);

  return difference === 0 ? 10 : difference === 1 ? 3 : 0;
}

export function isOverComplete(legalBalls: number): boolean {
  return legalBalls > 0 && legalBalls % 6 === 0;
}
