import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatFrameTime } from '../../src/lib/time';
import { validateSettings } from '../../src/lib/settings';
import { FrameHistory } from '../../src/pages/player/frames';
import { setupRepeat } from '../../src/pages/player/repeat';
import { jumpPosition, parseTimestamp } from '../../src/pages/player/seeking';
import { isQuiet, SilenceDetector } from '../../src/pages/player/silence';
import { setupSpaceBoost } from '../../src/pages/player/space-boost';
import { PlaybackSpeed } from '../../src/pages/player/playback-speed';
import { state } from '../../src/pages/player/state';

describe('frame stepping', () => {
  it('shows sub-second changes and carries rounding across minute boundaries', () => {
    expect(formatFrameTime(0)).toBe('0:00.000');
    expect(formatFrameTime(1 / 60)).toBe('0:00.017');
    expect(formatFrameTime(59.9999)).toBe('1:00.000');
    expect(formatFrameTime(3600.25)).toBe('1:00:00.250');
  });

  it.each([24, 25, 29.97, 30, 48, 50, 59.94, 60])(
    'follows %s FPS instead of assuming 48',
    (fps) => {
      const history = new FrameHistory();
      for (let i = 0; i <= 10; i++) history.observe(i / fps, i + 1);
      const next = history.target(10 / fps, 1, 0);
      expect(next).toBeCloseTo(11 / fps, 3);
      expect(history.target(10 / fps, -3, 0)).toBeCloseTo(7 / fps, 3);
      if (fps !== 48) expect(Math.abs(next - 11 / fps)).toBeLessThan(Math.abs(1 / 48 - 1 / fps));
    },
  );
  it('retraces uneven timestamps and allows an explicit step and rate', () => {
    const history = new FrameHistory();
    [0, 0.02, 0.08, 0.11, 0.15].forEach((time, i) => history.observe(time, i + 1));
    expect(history.target(0.151, -2, 0)).toBeCloseTo(0.08, 3);
    expect(history.target(0.021, 1, 0)).toBeCloseTo(0.08, 3);
    expect(history.target(1, 5, 25)).toBeCloseTo(1.2);
    expect(history.target(1, -5, 25)).toBeCloseTo(0.8);
  });
  it('keeps backward steps aligned when the clock leads the last callback', () => {
    const history = new FrameHistory();
    history.observe(1, 1);
    history.observe(1.05, 2);
    const previous = history.target(1.12, -1, 0);
    expect(previous).toBeCloseTo(1.05, 3);
    expect(history.target(previous, -1, 0)).toBeCloseTo(1, 3);
    history.observe(1.45, 3, true);
    expect(history.target(1.45, 1, 0)).toBeCloseTo(1.5, 3);
  });
  it('uses manifest FPS before observations', () => {
    expect(new FrameHistory().target(0, 1, 0, 25)).toBeCloseTo(0.04);
  });
  it('rejects invalid frame settings', () => {
    expect(validateSettings({ frameStep: 1.2, frameRateOverride: -1 })).toHaveLength(2);
    expect(validateSettings({ frameStep: 3, frameRateOverride: 23.976 })).toEqual([]);
  });
});

const ranges = (start: number, end: number) => ({ length: 1, start: () => start, end: () => end });
describe('jump to time', () => {
  it.each([
    ['0:00', 0],
    ['90:05', 5405],
    ['01:24:35', 5075],
  ])('parses %s', (value, expected) => {
    expect(parseTimestamp(value)).toBe(expected);
  });
  it.each(['', '10', '02:60', '0:65:01', '-1:00', '1:2', '01:00junk'])('rejects %s', (text) => {
    expect(parseTimestamp(text)).toBeUndefined();
  });
  it('bounds seeks and skips live gaps', () => {
    const video = {
      duration: 10,
      buffered: ranges(90, 100),
      seekable: ranges(110, 140),
    } as unknown as HTMLVideoElement;
    expect(jumpPosition(video, 15, false)).toBe(10);
    expect(jumpPosition(video, 5, true)).toBe(95);
    expect(jumpPosition(video, 15, true)).toBe(110);
    expect(jumpPosition(video, 100, true)).toBe(140);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  state.video = null;
});

describe('Space', () => {
  function setup() {
    vi.useFakeTimers();
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', new EventTarget());
    const controller = Object.assign(new EventTarget(), { querySelector: () => ({ dataset: {} }) });
    const video = Object.assign(new EventTarget(), { paused: false, playbackRate: 1.5 });
    state.video = video as HTMLVideoElement;
    const toggle = vi.fn();
    const speed = new PlaybackSpeed(video);
    const press = setupSpaceBoost(controller as unknown as HTMLElement, state.video, speed, toggle);
    const release = () => win.dispatchEvent(Object.assign(new Event('keyup'), { key: ' ' }));
    return { speed, win, video, toggle, press, release };
  }
  it('toggles only on release of a tap', () => {
    const { toggle, press, release } = setup();
    press();
    expect(toggle).not.toHaveBeenCalled();
    release();
    expect(toggle).toHaveBeenCalledOnce();
  });
  it.each(['keyup', 'blur', 'pause'])('restores the previous rate on %s', (reason) => {
    const { speed, win, video, toggle, press, release } = setup();
    press();
    vi.advanceTimersByTime(500);
    expect(video.playbackRate).toBe(2);
    expect(speed.selected).toBe(1.5);
    if (reason === 'blur') win.dispatchEvent(new Event('blur'));
    if (reason === 'pause') video.dispatchEvent(new Event('pause'));
    release();
    expect(video.playbackRate).toBe(1.5);
    expect(toggle).not.toHaveBeenCalled();
  });
});

it('clears live A–B markers when the first position expires', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  const range = {
    style: { setProperty: vi.fn() },
    toggleAttribute: vi.fn(),
    getAttribute: () => '10:50',
  };
  const status = { textContent: '' };
  vi.stubGlobal('document', {
    querySelector(sel: string) {
      if (sel === 'media-time-range') return range;
      if (sel === '#loop-status') return status;
      return { toggleAttribute: vi.fn() };
    },
  });
  const video = Object.assign(new EventTarget(), {
    readyState: 4,
    duration: Infinity,
    currentTime: 12,
    seekable: ranges(10, 50),
    buffered: ranges(10, 20),
  }) as unknown as HTMLVideoElement;
  state.video = video;
  const notify = vi.fn();
  const repeat = setupRepeat(video, notify);
  repeat.markA();
  expect(status.textContent).toContain('0:12.000');
  repeat.markB();
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('past A'), 'marker', 'warning');
  video.currentTime = 12.125;
  repeat.markB();
  expect(status.textContent).toContain('0:12.000 – 0:12.125');
  expect(notify).toHaveBeenLastCalledWith('Looping 0:12.000–0:12.125', 'repeat');
  expect(video.currentTime).toBe(12);
  Object.assign(video, { buffered: ranges(20, 30), seekable: ranges(20, 60) });
  vi.advanceTimersByTime(1000);
  expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('expired'), 'marker', 'warning');
  expect(status.textContent).toBe('');
  expect(range.toggleAttribute).toHaveBeenCalledWith('data-a', false);
  expect(vi.getTimerCount()).toBe(0);
});

it('distinguishes quiet samples from speech-level signals', () => {
  expect(isQuiet(new Float32Array([0, 0.001, -0.001]))).toBe(true);
  expect(isQuiet(new Float32Array([0, 0.1, -0.1]))).toBe(false);
});

describe('silence detection', () => {
  it('requires audible input before speeding through quiet gaps', () => {
    const detector = new SilenceDetector();
    expect(detector.sample(0, true)).toBe('restore');
    expect(detector.sample(2, true)).toBe('restore');
    detector.sample(3, false);
    expect(detector.sample(4, true)).toBe('restore');
    expect(detector.sample(4.6, true)).toBe('accelerate');
    expect(detector.sample(8, true)).toBe('accelerate');
    expect(detector.sample(8.1, false)).toBe('restore');
    detector.sample(4, true);
    expect(detector.sample(5, true)).toEqual({ seekTo: 7.8 });
  });

  it('does not learn a gap across a seek', () => {
    const detector = new SilenceDetector();
    detector.sample(0, false);
    detector.sample(1, true);
    detector.interrupt();
    detector.sample(50, true);
    detector.sample(51, false);
    detector.sample(1, true);
    expect(detector.sample(2, true)).toBe('accelerate');
  });
});

describe('speed overrides', () => {
  it('keeps the chosen rate when a hold interrupts silence skipping', () => {
    const video = { playbackRate: 1.25 };
    const speed = new PlaybackSpeed(video);
    speed.begin('silence');
    expect(video.playbackRate).toBe(4);
    speed.begin('space');
    speed.end('silence');
    expect(speed.selected).toBe(1.25);
    expect(video.playbackRate).toBe(2);
    speed.end('space');
    expect(video.playbackRate).toBe(1.25);
  });

  it('applies an external preference after a locked boost ends', () => {
    const video = { playbackRate: 1 };
    const speed = new PlaybackSpeed(video);
    speed.begin('pointer');
    speed.lockPointer();
    speed.applyPreference(1.75);
    expect(speed.selected).toBe(1.75);
    expect(video.playbackRate).toBe(2);
    expect(speed.begin('silence')).toBe(false);
    speed.end();
    expect(video.playbackRate).toBe(1.75);
  });
});
