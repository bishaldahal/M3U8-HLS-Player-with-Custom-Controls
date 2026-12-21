import { describe, expect, it, vi } from 'vitest';
import { state } from '../../src/pages/player/state';
import {
  SEEK_STEP_SECONDS,
  nextSeekTotal,
  setupGestures,
  tapZone,
} from '../../src/pages/player/gestures';

describe('tapZone', () => {
  it('splits the player into thirds', () => {
    expect(tapZone(10, 300)).toBe('left');
    expect(tapZone(150, 300)).toBe('center');
    expect(tapZone(290, 300)).toBe('right');
  });

  it('treats the exact third boundaries as center', () => {
    expect(tapZone(100, 300)).toBe('center');
    expect(tapZone(200, 300)).toBe('center');
  });
});

describe('nextSeekTotal', () => {
  it('starts at one step', () => {
    expect(nextSeekTotal(null, 'right')).toBe(SEEK_STEP_SECONDS);
  });

  it('adds up repeated taps on the same side', () => {
    expect(nextSeekTotal({ side: 'left', total: 20 }, 'left')).toBe(30);
  });

  it('restarts when switching sides', () => {
    expect(nextSeekTotal({ side: 'left', total: 20 }, 'right')).toBe(SEEK_STEP_SECONDS);
  });
});

describe('temporary playback speed', () => {
  it.each([undefined, 1.75, 2])('respects a new speed request of %s on release', (rate) => {
    const previous = { video: state.video, rateBeforeLongPress: state.rateBeforeLongPress };
    vi.useFakeTimers();
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    vi.stubGlobal('document', new EventTarget());
    try {
      const video = { paused: false, playbackRate: 1.25 } as HTMLVideoElement;
      state.video = video;
      const badge = { hidden: true };
      const layer = Object.assign(new EventTarget(), { querySelector: () => badge });
      const controller = Object.assign(new EventTarget(), { querySelector: () => layer });
      setupGestures(controller as unknown as HTMLElement);
      const touch = (type: string) =>
        layer.dispatchEvent(Object.assign(new Event(type), { pointerType: 'touch', pointerId: 1 }));
      touch('pointerdown');
      vi.advanceTimersByTime(500);
      expect(video.playbackRate).toBe(2);
      expect(state.rateBeforeLongPress).toBe(1.25);
      if (rate !== undefined) {
        controller.dispatchEvent(new CustomEvent('mediaplaybackraterequest', { detail: rate }));
        video.playbackRate = rate;
      }
      touch('pointerup');
      expect(video.playbackRate).toBe(rate ?? 1.25);
      expect(state.rateBeforeLongPress).toBeUndefined();
      expect(badge.hidden).toBe(true);
    } finally {
      Object.assign(state, previous);
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
