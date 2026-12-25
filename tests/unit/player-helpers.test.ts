import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  preserveDashBufferOnQualityChange,
  trackPlaybackResumePosition,
} from '../../src/pages/player/media';
import type { StreamVideoElement } from '../../src/pages/player/types';
import { seekToPlaybackFraction } from '../../src/pages/player/seeking';
import {
  resolveLiveResumePosition,
  getMergedLivePlaybackRanges,
} from '../../src/pages/player/live-timeline';
import { state } from '../../src/pages/player/state';
import { nextPlaybackRate } from '../../src/lib/shortcuts';
import {
  buildNetworkFailureMessage,
  createPlaybackErrorTracker,
  getHlsErrorMessage,
  failureHint,
  getMediaErrorMessage,
  isRecoverableEngineError,
  normalizeErrorMessage,
  truncateText,
} from '../../src/pages/player/errors';
import { getDrmErrorText, isLikelyDrmError, sanitizeDrmConfig } from '../../src/pages/player/drm';
import { rewriteImports } from '../../scripts/vendor.config';

describe('manual DASH quality changes', () => {
  const liveEdgeToleranceSeconds = 5;
  const dvrWindowEnd = 46;

  it.each([
    {
      scenario: 'normal playback near the target delay',
      isLive: true,
      currentTime: 32,
      targetDelay: 12,
      dvrStart: 0,
      expectBufferReplacement: true,
    },
    {
      scenario: 'rewound playback behind the target delay',
      isLive: true,
      currentTime: 26,
      targetDelay: 12,
      dvrStart: 0,
      expectBufferReplacement: false,
    },
    {
      scenario: 'buffered footage outside the DVR window',
      isLive: true,
      currentTime: 32,
      targetDelay: 12,
      dvrStart: 33,
      expectBufferReplacement: false,
    },
    {
      scenario: 'an invalid target delay',
      isLive: true,
      currentTime: 26,
      targetDelay: NaN,
      dvrStart: 0,
      expectBufferReplacement: false,
    },
    {
      scenario: 'rewound playback without delay metadata',
      isLive: true,
      currentTime: 26,
      expectBufferReplacement: false,
    },
    {
      scenario: 'near-live playback without delay metadata',
      isLive: true,
      currentTime: 44,
      expectBufferReplacement: true,
    },
    {
      scenario: 'on-demand playback',
      isLive: false,
      currentTime: 26,
      expectBufferReplacement: true,
    },
  ])(
    'sets buffer replacement to $expectBufferReplacement for $scenario',
    ({ isLive, currentTime, targetDelay, dvrStart, expectBufferReplacement }) => {
      const selectRepresentation = vi.fn();
      const dashPlayer = {
        isDynamic: () => isLive,
        getTargetLiveDelay: targetDelay === undefined ? undefined : () => targetDelay,
        getDvrWindow: () => ({ start: dvrStart, end: dvrWindowEnd }),
        setRepresentationForTypeById: selectRepresentation,
      };
      const video = { currentTime, api: dashPlayer } as unknown as StreamVideoElement;
      preserveDashBufferOnQualityChange(video, liveEdgeToleranceSeconds);
      dashPlayer.setRepresentationForTypeById('video', 'low', true);
      expect(selectRepresentation).toHaveBeenCalledExactlyOnceWith(
        'video',
        'low',
        expectBufferReplacement,
      );
    },
  );
});

describe('percentage shortcuts after a rendition switch', () => {
  const initialResumePosition = state.resumePositionSeconds;
  const initialStreamType = state.mediaStreamType;
  const initialProtocol = state.streamType;
  afterEach(() => {
    state.streamType = initialProtocol;
    state.mediaStreamType = initialStreamType;
    state.resumePositionSeconds = initialResumePosition;
  });

  it.each([0.5, 0.9])(
    'keeps a seek to %s in the final five seconds when play precedes seeked',
    (fraction) => {
      const video = Object.assign(new EventTarget(), {
        currentTime: 2,
        duration: 8,
        paused: true,
      }) as HTMLVideoElement;
      trackPlaybackResumePosition(video);
      video.dispatchEvent(new Event('pause'));
      seekToPlaybackFraction(video, fraction);
      video.dispatchEvent(new Event('play'));
      expect(video.currentTime).toBe(8 * fraction);
    },
  );

  it('leaves native replay at the start after the video ends', () => {
    const video = Object.assign(new EventTarget(), {
      currentTime: 0,
      duration: 8,
    }) as HTMLVideoElement;
    state.resumePositionSeconds = 8;
    trackPlaybackResumePosition(video);
    video.dispatchEvent(new Event('play'));
    expect(video.currentTime).toBe(0);
  });

  it('replaces the paused position before a seek to zero finishes', () => {
    const video = { currentTime: 42, duration: 100, paused: true } as HTMLVideoElement;
    state.resumePositionSeconds = 42;
    seekToPlaybackFraction(video, 0);
    expect(video.currentTime).toBe(0);
    expect(state.resumePositionSeconds).toBe(0);
  });

  it('ignores an unknown duration without losing the pause position', () => {
    const video = { currentTime: 42, duration: NaN } as HTMLVideoElement;
    state.resumePositionSeconds = 42;
    seekToPlaybackFraction(video, 0.5);
    expect(video.currentTime).toBe(42);
    expect(state.resumePositionSeconds).toBe(42);
  });

  function createTimeRanges(...timeIntervals: [number, number][]): TimeRanges {
    return {
      length: timeIntervals.length,
      start: (rangeIndex) => timeIntervals[rangeIndex]![0],
      end: (rangeIndex) => timeIntervals[rangeIndex]![1],
    };
  }

  it('distributes shortcuts across playable seconds without counting gaps or overlaps', () => {
    const video = {
      buffered: createTimeRanges([40, 60], [165, 175]),
      seekable: createTimeRanges([160, 180]),
      currentTime: 175,
    } as HTMLVideoElement;
    state.mediaStreamType = 'live';
    const seekPositions = Array.from({ length: 10 }, (_, numberKey) => {
      seekToPlaybackFraction(video, numberKey / 10);
      return video.currentTime;
    });
    expect(seekPositions).toEqual([40, 44, 48, 52, 56, 160, 164, 168, 172, 176]);
  });

  it('resumes at the next range at a gap boundary and preserves contiguous media', () => {
    const playableRanges = getMergedLivePlaybackRanges({
      buffered: createTimeRanges([40, 60], [100, 105]),
      seekable: createTimeRanges([60, 80], [100, 120]),
    });
    expect(resolveLiveResumePosition(playableRanges, 60)).toBe(60);
    expect(resolveLiveResumePosition(playableRanges, 80)).toBe(100);
    expect(resolveLiveResumePosition(playableRanges, 99)).toBe(100);
    expect(resolveLiveResumePosition([], 42)).toBeUndefined();
  });

  it.each([
    ['hls', null, 160],
    ['hls', 'EVENT', 100],
    ['dash', null, 100],
  ] as const)('rewinds %s (%s) to %s on immediate resume', (protocol, type, expectedStart) => {
    state.mediaStreamType = 'live';
    state.streamType = protocol;
    const video = Object.assign(new EventTarget(), {
      currentTime: 175,
      buffered: createTimeRanges([160, 180]),
      seekable: createTimeRanges([100, 180]),
      api: { latestLevelDetails: { type } },
    }) as unknown as HTMLVideoElement;
    trackPlaybackResumePosition(video);
    video.dispatchEvent(new Event('pause'));
    seekToPlaybackFraction(video, 0);
    video.dispatchEvent(new Event('play'));
    expect(video.currentTime).toBe(expectedStart);
    expect(state.resumePositionSeconds).toBe(expectedStart);
  });

  it('keeps older buffered footage available after the live playlist advances', () => {
    state.streamType = 'hls';
    const video = {
      currentTime: 175,
      buffered: createTimeRanges([40, 105]),
      seekable: createTimeRanges([100, 180]),
    } as HTMLVideoElement;
    state.mediaStreamType = 'live';
    seekToPlaybackFraction(video, 0);
    expect(video.currentTime).toBe(40);
    expect(state.resumePositionSeconds).toBe(40);
    seekToPlaybackFraction(video, 0.1);
    expect(video.currentTime).toBe(54);
  });

  it.each([
    [0, 100],
    [0.5, 150],
    [0.9, 174],
  ])('seeks fraction %s to %s in the DVR window', (fraction, expectedPositionSeconds) => {
    const video = {
      currentTime: 164,
      buffered: createTimeRanges([160, 180]),
      seekable: createTimeRanges([100, 130], [150, 180]),
    } as HTMLVideoElement;
    state.mediaStreamType = 'live';
    seekToPlaybackFraction(video, fraction);
    expect(video.currentTime).toBe(expectedPositionSeconds);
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

describe('HLS request failures', () => {
  const url = 'https://cdn.example.com/a.ts';

  it('explains a refused request', () => {
    const text = getHlsErrorMessage(
      { type: 'networkError', details: 'fragLoadError', frag: { url }, response: { code: 403 } },
      'https://example.com/v.m3u8',
    );
    expect(text).toContain(`Request: ${url}`);
    expect(text).toContain('cdn.example.com refused the request');
  });

  it('does not blame the network for a parsing error', () => {
    const error = { type: 'networkError', details: 'manifestParsingError' };
    expect(getHlsErrorMessage(error, url)).not.toContain('What to try');
  });
});
