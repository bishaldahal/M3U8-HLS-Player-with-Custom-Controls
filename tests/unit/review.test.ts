import { describe, expect, it } from 'vitest';
import { reviewDestination } from '../../src/lib/browser';

describe('review links', () => {
  it.each([
    ['unpacked', 'Firefox/130', 'addons.mozilla.org'],
    ['unpacked', 'Chrome/130 Edg/130', 'microsoftedge.microsoft.com'],
    ['unpacked', 'Chrome/130', 'chromewebstore.google.com'],
    ['gcefmpmkobjndjglciibnendclkahgma', 'Chrome/130 Edg/130', 'chromewebstore.google.com'],
    ['bmlnobfgkikeejhbbdlhjinbmdcfgaef', 'Chrome/130', 'microsoftedge.microsoft.com'],
  ])('routes %s on %s to %s', (id, agent, host) => {
    expect(new URL(reviewDestination(id, agent)!.url).hostname).toBe(host);
  });

  it('hides the invitation for unknown browsers', () => {
    expect(reviewDestination('unpacked', 'Unknown')).toBeNull();
  });
});
