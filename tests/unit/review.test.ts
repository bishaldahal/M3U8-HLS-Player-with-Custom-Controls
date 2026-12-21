import { afterEach, describe, expect, it, vi } from 'vitest';
import { reviewDestination } from '../../src/lib/browser';
import { canShowReviewPrompt, dismissReviewPrompt, snoozeReviewPrompt } from '../../src/lib/review';
import { hasPlayedEnough } from '../../src/pages/player/review';

describe('review invitation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function played(...ranges: [number, number][]): TimeRanges {
    return {
      length: ranges.length,
      start: (i) => ranges[i][0],
      end: (i) => ranges[i][1],
    };
  }

  it('counts played ranges without counting seeks or a resumed starting position', () => {
    expect(hasPlayedEnough(played())).toBe(false);
    expect(hasPlayedEnough(played([300, 315], [500, 514]))).toBe(false);
    expect(hasPlayedEnough(played([300, 315], [500, 515]))).toBe(true);
  });

  function mockStorage() {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: storage.set.bind(storage),
    });
    return storage;
  }

  it('allows a reminder after exactly two weeks and restarts the cooldown', () => {
    mockStorage();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
    expect(canShowReviewPrompt()).toBe(true);
    expect(snoozeReviewPrompt()).toBe(true);
    vi.setSystemTime(new Date('2027-01-05T11:59:59Z'));
    expect(canShowReviewPrompt()).toBe(false);
    vi.setSystemTime(new Date('2027-01-05T12:00:00Z'));
    expect(canShowReviewPrompt()).toBe(true);
    snoozeReviewPrompt();
    expect(canShowReviewPrompt()).toBe(false);
  });

  it('restarts the 14-day wait from each No thanks click', () => {
    mockStorage();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
    snoozeReviewPrompt();
    vi.setSystemTime(new Date('2026-12-22T12:05:00Z'));
    snoozeReviewPrompt();
    vi.setSystemTime(new Date('2027-01-05T12:00:00Z'));
    expect(canShowReviewPrompt()).toBe(false);
    vi.setSystemTime(new Date('2027-01-05T12:05:00Z'));
    expect(canShowReviewPrompt()).toBe(true);
    snoozeReviewPrompt();
    vi.setSystemTime(new Date('2027-01-19T12:05:00Z'));
    expect(canShowReviewPrompt()).toBe(true);
  });

  it('honors previous dismissals and permanent opt-outs', () => {
    const storage = mockStorage();
    storage.set('reviewPromptSeen', '1');
    expect(canShowReviewPrompt()).toBe(false);
    storage.clear();
    snoozeReviewPrompt();
    dismissReviewPrompt();
    expect(snoozeReviewPrompt()).toBe(false);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2100-01-01'));
    expect(canShowReviewPrompt()).toBe(false);
  });

  it('skips the invitation if storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(canShowReviewPrompt()).toBe(false);
    expect(snoozeReviewPrompt()).toBe(false);
  });
});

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
