import { afterEach, describe, expect, it, vi } from 'vitest';
import { preserveDashCatchUp, setupResumeTracking } from '../../src/pages/player/media';
import type { StreamVideoElement } from '../../src/pages/player/types';
import { seekToFraction } from '../../src/pages/player/keyboard';
import { livePlaybackPosition, livePlaybackRanges } from '../../src/pages/player/live-timeline';
import { state } from '../../src/pages/player/state';
import { nextPlaybackRate } from '../../src/lib/shortcuts';
import {
  buildNetworkFailureMessage,
  createPlaybackErrorTracker,
  failureHint,
  getMediaErrorMessage,
  isRecoverableEngineError,
  normalizeErrorMessage,
  truncateText,
} from '../../src/pages/player/errors';
import { getDrmErrorText, isLikelyDrmError, sanitizeDrmConfig } from '../../src/pages/player/drm';
import { rewriteImports } from '../../scripts/vendor.config';

describe('manual DASH quality changes', () => {
  it.each([
    { currentTime: 32, delay: 12, start: 0, replace: true },
    { currentTime: 26, delay: 12, start: 0, replace: false },
    { currentTime: 32, delay: 12, start: 33, replace: false },
    { currentTime: 26, delay: NaN, start: 0, replace: false },
  ])(
    'accounts for target latency $delay at $currentTime with DVR start $start',
    ({ currentTime, delay, start, replace }) => {
      const select = vi.fn();
      const api = {
        isDynamic: () => true,
        getTargetLiveDelay: () => delay,
        getDvrWindow: () => ({ start, end: 46 }),
        setRepresentationForTypeById: select,
      };
      preserveDashCatchUp({ currentTime, api } as unknown as StreamVideoElement, 5);
      api.setRepresentationForTypeById('video', 'low', true);
      expect(select).toHaveBeenCalledExactlyOnceWith('video', 'low', replace);
    },
  );

  it.each([
    { dynamic: true, currentTime: 26, forceReplace: false },
    { dynamic: true, currentTime: 44, forceReplace: true },
    { dynamic: false, currentTime: 26, forceReplace: true },
  ])(
    'preserves the catch-up buffer only behind live at $currentTime (live: $dynamic)',
    ({ dynamic, currentTime, forceReplace }) => {
      const select = vi.fn();
      const api = {
        isDynamic: () => dynamic,
        getDvrWindow: () => ({ end: 46 }),
        setRepresentationForTypeById: select,
      };
      preserveDashCatchUp({ currentTime, api } as unknown as StreamVideoElement, 5);
      api.setRepresentationForTypeById('video', 'low', true);
      expect(select).toHaveBeenCalledExactlyOnceWith('video', 'low', forceReplace);
    },
  );
});

describe('percentage shortcuts after a rendition switch', () => {
  const initialPosition = state.resumePosition;
  afterEach(() => {
    state.resumePosition = initialPosition;
  });

  it.each([0.5, 0.9])(
    'keeps a seek to %s in the final five seconds when play precedes seeked',
    (fraction) => {
      const video = Object.assign(new EventTarget(), {
        currentTime: 2,
        duration: 8,
        paused: true,
      }) as HTMLVideoElement;
      setupResumeTracking(video);
      video.dispatchEvent(new Event('pause'));
      seekToFraction(video, fraction);
      video.dispatchEvent(new Event('play'));
      expect(video.currentTime).toBe(8 * fraction);
    },
  );

  it('leaves native replay at the start after the video ends', () => {
    const video = Object.assign(new EventTarget(), {
      currentTime: 0,
      duration: 8,
    }) as HTMLVideoElement;
    state.resumePosition = 8;
    setupResumeTracking(video);
    video.dispatchEvent(new Event('play'));
    expect(video.currentTime).toBe(0);
  });

  it('replaces the paused position before a seek to zero finishes', () => {
    const video = { currentTime: 42, duration: 100, paused: true } as HTMLVideoElement;
    state.resumePosition = 42;
    seekToFraction(video, 0);
    expect(video.currentTime).toBe(0);
    expect(state.resumePosition).toBe(0);
  });

  it('ignores an unknown duration without losing the pause position', () => {
    const video = { currentTime: 42, duration: NaN } as HTMLVideoElement;
    state.resumePosition = 42;
    seekToFraction(video, 0.5);
    expect(video.currentTime).toBe(42);
    expect(state.resumePosition).toBe(42);
  });

  function ranges(...pairs: [number, number][]): TimeRanges {
    return {
      length: pairs.length,
      start: (i) => pairs[i]![0],
      end: (i) => pairs[i]![1],
    };
  }

  it('distributes shortcuts across playable seconds without counting gaps or overlaps', () => {
    const video = {
      buffered: ranges([40, 60], [165, 175]),
      seekable: ranges([160, 180]),
      currentTime: 175,
    } as HTMLVideoElement;
    const previousType = state.mediaStreamType;
    try {
      state.mediaStreamType = 'live';
      const positions = Array.from({ length: 10 }, (_, key) => {
        seekToFraction(video, key / 10);
        return video.currentTime;
      });
      expect(positions).toEqual([40, 44, 48, 52, 56, 160, 164, 168, 172, 176]);
    } finally {
      state.mediaStreamType = previousType;
    }
  });

  it('resumes at the next range at a gap boundary and preserves contiguous media', () => {
    const timeline = livePlaybackRanges({
      buffered: ranges([40, 60], [100, 105]),
      seekable: ranges([60, 80], [100, 120]),
    });
    expect(livePlaybackPosition(timeline, 60)).toBe(60);
    expect(livePlaybackPosition(timeline, 80)).toBe(100);
    expect(livePlaybackPosition(timeline, 99)).toBe(100);
    expect(livePlaybackPosition([], 42)).toBeUndefined();
  });

  it('keeps older buffered footage available after the live playlist advances', () => {
    const video = {
      currentTime: 175,
      buffered: ranges([40, 105]),
      seekable: ranges([100, 180]),
    } as HTMLVideoElement;
    const previousType = state.mediaStreamType;
    try {
      state.mediaStreamType = 'live';
      seekToFraction(video, 0);
      expect(video.currentTime).toBe(40);
      expect(state.resumePosition).toBe(40);
      seekToFraction(video, 0.1);
      expect(video.currentTime).toBe(54);
    } finally {
      state.mediaStreamType = previousType;
    }
  });

  it.each([
    [0, 100],
    [0.5, 150],
    [0.9, 174],
  ])('seeks fraction %s to %s in the DVR window', (fraction, expected) => {
    const video = {
      currentTime: 164,
      buffered: ranges([160, 180]),
      seekable: ranges([100, 130], [150, 180]),
    } as HTMLVideoElement;
    const previousType = state.mediaStreamType;
    try {
      state.mediaStreamType = 'live';
      seekToFraction(video, fraction);
      expect(video.currentTime).toBe(expected);
    } finally {
      state.mediaStreamType = previousType;
    }
  });
});

describe('nextPlaybackRate', () => {
  it.each([
    [1, '>', 1.1],
    [1, '<', 0.9],
    [1, '+', 1.5],
    [1, '-', 0.5],
    [0.1, '+', 0.5],
    [0.1, '<', 0.1],
    [9.8, '+', 10],
  ])('%s with %s → %s', (rate, key, expected) => {
    expect(nextPlaybackRate(rate, key)).toBe(expected);
  });
});

describe('error helpers', () => {
  it('truncates long text', () => {
    expect(truncateText('abcdef', 3)).toBe('abc…');
    expect(truncateText('abc', 3)).toBe('abc');
  });

  it('maps MediaError codes', () => {
    expect(getMediaErrorMessage({ code: 4 } as MediaError)).toMatch(/not supported/);
    expect(getMediaErrorMessage(null)).toBe('Unknown media error');
  });

  it('normalizes hls.js-style payloads', () => {
    expect(
      normalizeErrorMessage({
        type: 'networkError',
        details: 'manifestLoadError',
        response: { code: 403 },
      }),
    ).toBe('networkError: manifestLoadError | HTTP 403');
    expect(normalizeErrorMessage('plain')).toBe('plain');
    expect(normalizeErrorMessage(null)).toBe('Unknown playback error');
  });

  it('only reports network failures for the stream host', () => {
    const toFailure = buildNetworkFailureMessage('HLS', 'cdn.test');
    const base = { status: 404, statusText: 'Not Found', responseText: '' };
    expect(toFailure({ ...base, url: 'https://other.test/x.ts' })).toBeNull();
    expect(toFailure({ ...base, url: 'https://cdn.test/x.ts' })?.message).toContain('HTTP 404');
  });

  it('adds a hint for blocked requests', () => {
    const toFailure = buildNetworkFailureMessage('HLS', 'cdn.test');
    const failure = toFailure({
      url: 'https://cdn.test/a.m3u8',
      status: 403,
      statusText: 'Forbidden',
      responseText: '',
    });
    expect(failure?.message).toMatch(/What to try: .*Site headers/s);
    expect(failureHint(0, 'cdn.test')).toMatch(/No response from cdn.test/);
    expect(failureHint(503, 'cdn.test')).toMatch(/server error/);
    expect(failureHint(400, 'cdn.test')).toBe('');
  });

  it('tracks concrete vs. generic errors', () => {
    const shown: string[] = [];
    const tracker = createPlaybackErrorTracker((title) => shown.push(title));
    tracker.show('Generic', 'timeout', false);
    expect(tracker.hasConcreteError()).toBe(false);
    tracker.show('Real', 'HTTP 403');
    expect(tracker.getConcreteError()).toEqual({ title: 'Real', message: 'HTTP 403' });
    expect(shown).toEqual(['Generic', 'Real']);
  });

  it('records errors without showing them', () => {
    const shown: string[] = [];
    const tracker = createPlaybackErrorTracker((title) => shown.push(title));
    tracker.record('Network', 'HTTP 404');
    expect(shown).toEqual([]);
    expect(tracker.getConcreteError()).toEqual({ title: 'Network', message: 'HTTP 404' });
  });

  it('treats non-fatal engine errors as recoverable', () => {
    expect(isRecoverableEngineError({ fatal: false, details: 'bufferStalledError' })).toBe(true);
    expect(isRecoverableEngineError({ detail: {}, data: { fatal: false } })).toBe(true);
    expect(isRecoverableEngineError({ fatal: true })).toBe(false);
    expect(isRecoverableEngineError({ error: { message: 'dash failure' } })).toBe(false);
  });
});

describe('DRM helpers', () => {
  it('detects DRM-related errors', () => {
    expect(isLikelyDrmError({ error: { message: 'Widevine license request failed' } })).toBe(true);
    expect(isLikelyDrmError({ message: 'segment 404' })).toBe(false);
  });

  it('does not treat codec or decoder failures as DRM errors', () => {
    expect(
      isLikelyDrmError({
        error: { code: 0, message: 'audio decoder: kUnsupportedConfig' },
      }),
    ).toBe(false);
    expect(isLikelyDrmError({ message: 'MEDIA_ERR_SRC_NOT_SUPPORTED in media element' })).toBe(
      false,
    );
  });

  it('detects dash.js protection error codes', () => {
    expect(isLikelyDrmError({ error: { code: 111, message: 'x' } })).toBe(true);
    expect(isLikelyDrmError({ error: { code: 27, message: 'x' } })).toBe(false);
  });

  it('serializes error payloads to lowercase text', () => {
    expect(getDrmErrorText({ message: 'EME Failure' })).toContain('eme failure');
  });

  it('sanitizes stored configs', () => {
    expect(sanitizeDrmConfig(null)).toBeNull();
    expect(sanitizeDrmConfig({ widevineLicenseUrl: 1, headers: ['x'] })).toEqual({
      widevineLicenseUrl: '',
      headers: null,
      robustness: undefined,
    });
  });
});

describe('rewriteImports', () => {
  it('rewrites jsDelivr and bare specifiers to /vendor', () => {
    const src =
      'import{a}from"/npm/custom-media-element@1.4.5/+esm";import b from"hls.js";const d=import("/npm/dashjs@5.1.1/+esm")';
    expect(rewriteImports(src)).toBe(
      'import{a}from"/vendor/custom-media-element.js";import b from"/vendor/hls.js";const d=import("/vendor/dashjs.js")',
    );
  });

  it('does not rewrite similarly-named packages', () => {
    const src = 'import x from"/npm/hls-video-element@1.5.10/+esm"';
    expect(rewriteImports(src)).toBe('import x from"/vendor/hls-video-element.js"');
  });
});
