import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupSpaceBoost } from '../../src/pages/player/space-boost';
import { PlaybackSpeed } from '../../src/pages/player/playback-speed';
import { state } from '../../src/pages/player/state';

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
    const controller = Object.assign(new EventTarget(), { querySelector: () => ({}) });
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
