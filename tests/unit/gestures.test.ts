import { describe, expect, it, vi } from 'vitest';
import { state } from '../../src/pages/player/state';
import {
  SEEK_STEP_SECONDS,
  calculateCumulativeSeekSeconds,
  setupPlayerGestures,
  getTapZone,
} from '../../src/pages/player/gestures';

describe('getTapZone', () => {
  it('splits the player into thirds', () => {
    expect(getTapZone(10, 300)).toBe('left');
    expect(getTapZone(150, 300)).toBe('center');
    expect(getTapZone(290, 300)).toBe('right');
  });

  it('treats the exact third boundaries as center', () => {
    expect(getTapZone(100, 300)).toBe('center');
    expect(getTapZone(200, 300)).toBe('center');
  });
});

describe('calculateCumulativeSeekSeconds', () => {
  it('starts at one step', () => {
    expect(calculateCumulativeSeekSeconds(null, 'right')).toBe(SEEK_STEP_SECONDS);
  });

  it('adds up repeated taps on the same side', () => {
    expect(calculateCumulativeSeekSeconds({ side: 'left', totalSeekSeconds: 20 }, 'left')).toBe(30);
  });

  it('restarts when switching sides', () => {
    expect(calculateCumulativeSeekSeconds({ side: 'left', totalSeekSeconds: 20 }, 'right')).toBe(
      SEEK_STEP_SECONDS,
    );
  });
});

describe('temporary playback speed', () => {
  it.each([undefined, 1.75, 2])(
    'respects a new speed request of %s on release',
    (requestedPlaybackRate) => {
      const previousPlayerState = {
        video: state.video,
        playbackRateBeforeLongPress: state.playbackRateBeforeLongPress,
      };
      vi.useFakeTimers();
      vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
      vi.stubGlobal('document', new EventTarget());
      try {
        const video = { paused: false, playbackRate: 1.25 } as HTMLVideoElement;
        state.video = video;
        const playbackRateBadge = { hidden: true };
        const gestureLayer = Object.assign(new EventTarget(), {
          querySelector: () => playbackRateBadge,
        });
        const controller = Object.assign(new EventTarget(), { querySelector: () => gestureLayer });
        setupPlayerGestures(controller as unknown as HTMLElement);
        const dispatchTouchEvent = (type: string) =>
          gestureLayer.dispatchEvent(
            Object.assign(new Event(type), { pointerType: 'touch', pointerId: 1 }),
          );
        dispatchTouchEvent('pointerdown');
        vi.advanceTimersByTime(500);
        expect(video.playbackRate).toBe(2);
        expect(state.playbackRateBeforeLongPress).toBe(1.25);
        if (requestedPlaybackRate !== undefined) {
          controller.dispatchEvent(
            new CustomEvent('mediaplaybackraterequest', { detail: requestedPlaybackRate }),
          );
          video.playbackRate = requestedPlaybackRate;
        }
        dispatchTouchEvent('pointerup');
        expect(video.playbackRate).toBe(requestedPlaybackRate ?? 1.25);
        expect(state.playbackRateBeforeLongPress).toBeUndefined();
        expect(playbackRateBadge.hidden).toBe(true);
      } finally {
        Object.assign(state, previousPlayerState);
        vi.unstubAllGlobals();
        vi.useRealTimers();
      }
    },
  );
});
