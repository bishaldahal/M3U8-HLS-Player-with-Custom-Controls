import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('hold for 2× playback', () => {
  const initialVideo = state.video;
  const initialPlaybackRate = state.playbackRateBeforeLongPress;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'window',
      Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) }),
    );
    vi.stubGlobal('document', new EventTarget());
  });

  afterEach(() => {
    state.video = initialVideo;
    state.isPlaybackSpeedLocked = false;
    state.playbackRateBeforeLongPress = initialPlaybackRate;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function setupGestureTest(pointerType = 'touch') {
    const video = {
      paused: false,
      playbackRate: 1.25,
      pause: vi.fn(),
    } as unknown as HTMLVideoElement;
    state.video = video;
    const playbackRateBadge = { hidden: true, textContent: '', classList: { toggle: vi.fn() } };
    const gestureLayer = Object.assign(new EventTarget(), {
      querySelector: () => playbackRateBadge,
    });
    const controller = Object.assign(new EventTarget(), { querySelector: () => gestureLayer });
    setupPlayerGestures(controller as unknown as HTMLElement);

    function pointer(type: string, clientY = 100, clientX = 100, pointerId = 1) {
      gestureLayer.dispatchEvent(
        Object.assign(new Event(type), { pointerType, pointerId, clientX, clientY }),
      );
    }

    function holdForDoubleSpeed() {
      pointer('pointerdown');
      vi.advanceTimersByTime(500);
      expect(video.playbackRate).toBe(2);
      expect(state.playbackRateBeforeLongPress).toBe(1.25);
    }

    return { video, controller, gestureLayer, playbackRateBadge, pointer, holdForDoubleSpeed };
  }

  it.each([0.5, 1.25, 2, 3])('holds at 2× from %s× until release', (selectedRate) => {
    const { video, pointer, playbackRateBadge } = setupGestureTest();
    video.playbackRate = selectedRate;
    pointer('pointerdown');
    vi.advanceTimersByTime(500);
    expect(video.playbackRate).toBe(2);
    expect(playbackRateBadge.textContent).toBe('Pull down to lock 2x speed');
    pointer('pointerup');
    expect(video.playbackRate).toBe(selectedRate);
  });

  it('allows the desktop context menu after locking speed', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
    const { gestureLayer, pointer, holdForDoubleSpeed } = setupGestureTest('mouse');
    holdForDoubleSpeed();
    pointer('pointermove', 160);
    pointer('pointerup', 160);
    expect(state.isPlaybackSpeedLocked).toBe(true);
    expect(gestureLayer.dispatchEvent(new Event('contextmenu', { cancelable: true }))).toBe(true);
  });

  it.each(['touch', 'mouse'])(
    'pins and unpins with two separate downward drags using %s',
    (pointerType) => {
      const { video, playbackRateBadge, pointer, holdForDoubleSpeed } =
        setupGestureTest(pointerType);
      holdForDoubleSpeed();
      expect(playbackRateBadge.textContent).toBe('Pull down to lock 2x speed');
      pointer('pointermove', 148);
      expect(playbackRateBadge.textContent).toBe('Release to lock 2x speed');
      expect(playbackRateBadge.classList.toggle).toHaveBeenLastCalledWith('ready-to-release', true);
      pointer('pointerup', 148);
      pointer('click');
      expect(video.playbackRate).toBe(2);
      expect(state.playbackRateBeforeLongPress).toBe(1.25);
      expect(playbackRateBadge.textContent).toBe('2x speed locked');
      expect(playbackRateBadge.hidden).toBe(false);
      vi.advanceTimersByTime(2000);
      expect(playbackRateBadge.hidden).toBe(true);
      expect(video.playbackRate).toBe(2);
      pointer('pointerdown');
      vi.advanceTimersByTime(500);
      expect(playbackRateBadge.textContent).toBe('Pull down to unlock 2x speed');
      pointer('pointermove', 160);
      expect(playbackRateBadge.textContent).toBe('Release to unlock 2x speed');
      expect(playbackRateBadge.classList.toggle).toHaveBeenLastCalledWith('ready-to-release', true);
      expect(video.playbackRate).toBe(2);
      pointer('pointerup', 160);
      pointer('click');
      expect(video.playbackRate).toBe(1.25);
      expect(video.pause).not.toHaveBeenCalled();
      expect(playbackRateBadge.textContent).toBe('Back to 1.25×');
      expect(playbackRateBadge.hidden).toBe(false);
      vi.advanceTimersByTime(2000);
      expect(playbackRateBadge.hidden).toBe(true);
    },
  );

  it('shows the actual speed restored after unpinning', () => {
    const { video, pointer, playbackRateBadge } = setupGestureTest();
    video.playbackRate = 1;
    pointer('pointerdown');
    vi.advanceTimersByTime(500);
    pointer('pointermove', 160);
    pointer('pointerup', 160);
    pointer('pointerdown');
    pointer('pointermove', 160);
    pointer('pointerup', 160);
    expect(playbackRateBadge.textContent).toBe('Back to 1×');
  });

  it('keeps feedback visible during a gesture and cancels stale hide timers', () => {
    const { pointer, playbackRateBadge, holdForDoubleSpeed } = setupGestureTest();
    holdForDoubleSpeed();
    pointer('pointermove', 160);
    vi.advanceTimersByTime(3000);
    expect(playbackRateBadge.hidden).toBe(false);
    pointer('pointerup', 160);
    pointer('pointerdown');
    pointer('pointermove', 160);
    pointer('pointerup', 160);
    holdForDoubleSpeed();
    vi.advanceTimersByTime(3000);
    expect(playbackRateBadge.textContent).toBe('Pull down to lock 2x speed');
    expect(playbackRateBadge.hidden).toBe(false);
    pointer('pointerup');
    expect(playbackRateBadge.hidden).toBe(true);
  });

  it('cancels a pending lock when the drag retreats before release', () => {
    const { video, pointer, playbackRateBadge, holdForDoubleSpeed } = setupGestureTest();
    holdForDoubleSpeed();
    pointer('pointermove', 190);
    pointer('pointermove', 110);
    expect(playbackRateBadge.textContent).toBe('Pull down to lock 2x speed');
    expect(playbackRateBadge.classList.toggle).toHaveBeenLastCalledWith('ready-to-release', false);
    pointer('pointerup', 110);
    expect(video.playbackRate).toBe(1.25);
    expect(playbackRateBadge.hidden).toBe(true);
  });

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    'keeps the lock if the unlock gesture is withdrawn or interrupted by %s',
    (endEvent) => {
      const { video, pointer, playbackRateBadge, holdForDoubleSpeed } = setupGestureTest();
      holdForDoubleSpeed();
      pointer('pointermove', 160);
      pointer('pointerup', 160);
      pointer('pointerdown');
      pointer('pointermove', 120);
      expect(playbackRateBadge.textContent).toBe('Pull down to unlock 2x speed');
      pointer('pointermove', 160);
      if (endEvent === 'pointerup') pointer('pointermove', 40);
      pointer(endEvent);
      expect(video.playbackRate).toBe(2);
      expect(playbackRateBadge.hidden).toBe(true);
    },
  );

  it('ignores horizontal movement and unrelated pointers', () => {
    const { video, pointer, holdForDoubleSpeed } = setupGestureTest();
    holdForDoubleSpeed();
    pointer('pointermove', 160, 200);
    pointer('pointerup', 160, 100, 2);
    expect(video.playbackRate).toBe(2);
    pointer('pointerup');
    expect(video.playbackRate).toBe(1.25);
  });

  it.each(['pointercancel', 'lostpointercapture'])(
    'cancels an unfinished pin on %s',
    (eventName) => {
      const { video, pointer, holdForDoubleSpeed } = setupGestureTest();
      holdForDoubleSpeed();
      pointer('pointermove', 160);
      pointer(eventName);
      expect(video.playbackRate).toBe(1.25);
    },
  );

  it('keeps a normal mouse click available after a hold', () => {
    const { video, pointer, holdForDoubleSpeed } = setupGestureTest('mouse');
    holdForDoubleSpeed();
    pointer('pointerup');
    pointer('click');
    expect(video.pause).not.toHaveBeenCalled();
    pointer('pointerdown');
    pointer('pointerup');
    pointer('click');
    expect(video.pause).toHaveBeenCalledOnce();
  });

  it.each([undefined, 1.75, 2])(
    'respects a new speed request of %s on release',
    (requestedPlaybackRate) => {
      const { video, controller, pointer, playbackRateBadge, holdForDoubleSpeed } =
        setupGestureTest();
      holdForDoubleSpeed();
      if (requestedPlaybackRate !== undefined) {
        controller.dispatchEvent(
          new CustomEvent('mediaplaybackraterequest', { detail: requestedPlaybackRate }),
        );
        video.playbackRate = requestedPlaybackRate;
      }
      pointer('pointerup');
      expect(video.playbackRate).toBe(requestedPlaybackRate ?? 1.25);
      expect(state.playbackRateBeforeLongPress).toBeUndefined();
      expect(playbackRateBadge.hidden).toBe(true);
    },
  );

  it('clears the pin when the player requests another speed', () => {
    const { video, controller, pointer, playbackRateBadge, holdForDoubleSpeed } =
      setupGestureTest();
    holdForDoubleSpeed();
    pointer('pointermove', 160);
    pointer('pointerup', 160);
    controller.dispatchEvent(new CustomEvent('mediaplaybackraterequest', { detail: 1.5 }));
    video.playbackRate = 1.5;
    expect(playbackRateBadge.hidden).toBe(true);
    expect(state.playbackRateBeforeLongPress).toBeUndefined();
  });
});
