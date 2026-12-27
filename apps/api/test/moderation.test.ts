import { describe, expect, it } from 'vitest';
import { moderateLocally } from '../src/lib/moderation.js';

describe('Local chat moderation fallback', () => {
  it('allows harmless cricket discussion', () => {
    expect(moderateLocally('India is playing brilliantly!')).toBe('ALLOW');
  });

  it('blocks direct threats', () => {
    expect(moderateLocally('I will hurt you')).toBe('BLOCK');
  });

  it('blocks personal email addresses', () => {
    expect(moderateLocally('Contact me at person@example.com')).toBe('BLOCK');
  });

  it('blocks phone numbers', () => {
    expect(moderateLocally('Call me at +91 9876543210')).toBe('BLOCK');
  });

  it('blocks abusive language', () => {
    expect(moderateLocally('You are an asshole')).toBe('BLOCK');
  });
});
