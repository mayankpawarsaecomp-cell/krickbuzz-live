export type ModerationDecision = 'ALLOW' | 'BLOCK';

export function moderateLocally(text: string): ModerationDecision {
  const normalized = text.trim().toLowerCase();

  const containsPersonalInfo =
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text) ||
    /(?:\+?\d[\d\s().-]{8,}\d)/.test(text);

  const containsThreat =
    /\b(?:i will|i am going to|i'm going to|im going to)\s+(?:kill|hurt|attack|rape|shoot|bomb)\b/i.test(normalized);

  const containsAbuse =
    /\b(?:fuck|fucking|shit|bullshit|bitch|bastard|asshole|motherfucker)\b/i.test(normalized);

  return containsPersonalInfo || containsThreat || containsAbuse
    ? 'BLOCK'
    : 'ALLOW';
}
