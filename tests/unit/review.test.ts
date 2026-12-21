import { assert, afterEach, describe, expect, it, vi } from 'vitest';
import { reviewDestination } from '../../src/lib/browser';
import {
  reserveReviewPrompt,
  dismissReviewPrompt,
  snoozeReviewPrompt,
  nextReviewAt,
  startReviewWaitingPeriod,
} from '../../src/lib/review';
import { setStorage } from '../../src/lib/storage';

describe('review invitation', () => {
  afterEach(() => {
    setStorage(null);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function mockStorage() {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: storage.set.bind(storage),
    });
    return storage;
  }

  it('becomes eligible one week after installation without playback', async () => {
    mockStorage();
    const data: Record<string, unknown> = {};
    setStorage({
      get: async () => data,
      set: async (values) => {
        Object.assign(data, values);
      },
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
    await startReviewWaitingPeriod();
    const eligibleAt = await nextReviewAt();
    assert(eligibleAt !== null);
    expect(reserveReviewPrompt(eligibleAt)).toBe(false);
    vi.setSystemTime(new Date('2026-12-29T11:59:59Z'));
    expect(reserveReviewPrompt(eligibleAt)).toBe(false);
    vi.setSystemTime(new Date('2026-12-29T12:00:00Z'));
    expect(reserveReviewPrompt(eligibleAt)).toBe(true);
  });

  it('lets an existing installation show a prompt without an install date', async () => {
    mockStorage();
    setStorage({ get: async () => ({}), set: vi.fn() });
    const eligibleAt = await nextReviewAt();
    assert(eligibleAt !== null);
    expect(reserveReviewPrompt(eligibleAt)).toBe(true);
    // A second player opening at the same time must respect the reminder.
    expect(reserveReviewPrompt(eligibleAt)).toBe(false);
  });

  it('keeps the remaining cooldown on upgrade', async () => {
    const storage = mockStorage();
    setStorage({ get: async () => ({}), set: vi.fn() });
    vi.useFakeTimers();
    const tomorrow = Date.now() + 86400000;
    storage.set('reviewPromptSeen', String(tomorrow));
    const eligibleAt = await nextReviewAt();
    assert(eligibleAt !== null);
    expect(reserveReviewPrompt(eligibleAt)).toBe(false);
    vi.setSystemTime(tomorrow);
    expect(reserveReviewPrompt(eligibleAt)).toBe(true);
  });

  it('allows a reminder after exactly two weeks and restarts the cooldown', () => {
    mockStorage();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
    expect(reserveReviewPrompt(0)).toBe(true);
    vi.setSystemTime(new Date('2027-01-05T11:59:59Z'));
    expect(reserveReviewPrompt(0)).toBe(false);
    vi.setSystemTime(new Date('2027-01-05T12:00:00Z'));
    expect(reserveReviewPrompt(0)).toBe(true);
    expect(reserveReviewPrompt(0)).toBe(false);
  });

  it('restarts the 14-day wait from each Not now click', () => {
    mockStorage();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
    snoozeReviewPrompt();
    vi.setSystemTime(new Date('2026-12-22T12:05:00Z'));
    snoozeReviewPrompt();
    vi.setSystemTime(new Date('2027-01-05T12:00:00Z'));
    expect(reserveReviewPrompt(0)).toBe(false);
    vi.setSystemTime(new Date('2027-01-05T12:05:00Z'));
    expect(reserveReviewPrompt(0)).toBe(true);
    vi.setSystemTime(new Date('2027-01-19T12:05:00Z'));
    expect(reserveReviewPrompt(0)).toBe(true);
  });

  it('honors previous dismissals and permanent opt-outs', () => {
    const storage = mockStorage();
    storage.set('reviewPromptSeen', '1');
    expect(storage.get('reviewPromptSeen')).toBe('1');
    expect(reserveReviewPrompt(0)).toBe(false);
    storage.clear();
    snoozeReviewPrompt();
    dismissReviewPrompt();
    expect(snoozeReviewPrompt()).toBe(false);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2100-01-01'));
    expect(reserveReviewPrompt(0)).toBe(false);
  });

  it('skips setup after a permanent opt-out', async () => {
    mockStorage();
    const get = vi.fn();
    setStorage({ get, set: vi.fn() });
    dismissReviewPrompt();
    expect(await nextReviewAt()).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('respects an opt-out made in another tab before display', async () => {
    mockStorage();
    setStorage({ get: async () => ({}), set: vi.fn() });
    const deadline = await nextReviewAt();
    assert(deadline !== null);
    dismissReviewPrompt();
    expect(reserveReviewPrompt(deadline)).toBe(false);
  });

  it('skips setup if extension storage fails', async () => {
    mockStorage();
    setStorage({ get: vi.fn().mockRejectedValue(new Error('unavailable')), set: vi.fn() });
    expect(await nextReviewAt()).toBeNull();
  });

  it('skips the invitation if storage is unavailable', async () => {
    vi.stubGlobal('localStorage', undefined);
    expect(await nextReviewAt()).toBeNull();
    expect(reserveReviewPrompt(0)).toBe(false);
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
