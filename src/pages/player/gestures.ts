import { seekBySeconds } from './keyboard';
import { state } from './state';

export type TapZone = 'left' | 'center' | 'right';

export const SEEK_STEP_SECONDS = 10;
const DOUBLE_TAP_MS = 280;
const SEEK_CHAIN_MS = 800;
const LONG_PRESS_MS = 450;
const LONG_PRESS_PLAYBACK_RATE = 2;
const SPEED_FEEDBACK_DURATION_MS = 2000;
const SPEED_LOCK_DISTANCE_PX = 48;
const MOVE_TOLERANCE_PX = 12;

export function getTapZone(tapOffsetX: number, playerWidth: number): TapZone {
  if (tapOffsetX < playerWidth / 3) return 'left';
  if (tapOffsetX > (playerWidth * 2) / 3) return 'right';
  return 'center';
}

/** Repeated taps accumulate seek time until the user switches sides. */
export function calculateCumulativeSeekSeconds(
  previousSeek: { side: TapZone; totalSeekSeconds: number } | null,
  side: TapZone,
  seekStepSeconds = SEEK_STEP_SECONDS,
): number {
  return previousSeek?.side === side
    ? previousSeek.totalSeekSeconds + seekStepSeconds
    : seekStepSeconds;
}

function toggleFullscreen(controller: HTMLElement): void {
  if (document.fullscreenElement) void document.exitFullscreen?.();
  else void controller.requestFullscreen?.();
}

function togglePlay(video: HTMLVideoElement): void {
  if (video.paused) void video.play();
  else video.pause();
}

/** Lock to landscape in fullscreen on phones, the way native video players do. */
function setupOrientationLock(controller: HTMLElement): void {
  const coarsePointerQuery = window.matchMedia('(pointer: coarse)');
  document.addEventListener('fullscreenchange', () => {
    if (!coarsePointerQuery.matches) return;
    const video = state.video;
    if (document.fullscreenElement === controller) {
      if (video && video.videoWidth >= video.videoHeight) {
        screen.orientation?.lock?.('landscape').catch(() => {});
      }
    } else {
      try {
        screen.orientation?.unlock?.();
      } catch {
        // Not supported outside fullscreen on some browsers.
      }
    }
  });
}

export function setupPlayerGestures(controller: HTMLElement): void {
  const gestureLayer = controller.querySelector<HTMLElement>('.gesture-layer');
  if (!gestureLayer) return;
  const seekIndicators = {
    left: gestureLayer.querySelector<HTMLElement>('[data-side="left"]')!,
    right: gestureLayer.querySelector<HTMLElement>('[data-side="right"]')!,
  };
  const playbackRateBadge = gestureLayer.querySelector<HTMLElement>('.rate-feedback')!;

  let lastPointerType = 'mouse';
  let pointerStart: { x: number; y: number; id: number } | null = null;
  let speedGesture: 'pull' | 'release' | null = null;
  let suppressTap = false;
  let hideSpeedFeedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let longPressTimer: ReturnType<typeof setTimeout> | undefined;
  let singleTapTimer: ReturnType<typeof setTimeout> | undefined;
  let recentSeekSequence: { side: TapZone; totalSeekSeconds: number; expiresAtMs: number } | null =
    null;
  const hideIndicatorTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  // media-controller toggles its controls when a touch pointerup targets itself.
  const togglePlayerControls = () =>
    controller.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch' }));

  const showSeekFeedback = (side: 'left' | 'right', totalSeekSeconds: number) => {
    const seekIndicator = seekIndicators[side];
    seekIndicator.textContent =
      side === 'left' ? `« ${totalSeekSeconds}s` : `${totalSeekSeconds}s »`;
    seekIndicator.classList.remove('show');
    void seekIndicator.offsetWidth;
    seekIndicator.classList.add('show');
    clearTimeout(hideIndicatorTimers.get(seekIndicator));
    hideIndicatorTimers.set(
      seekIndicator,
      setTimeout(() => seekIndicator.classList.remove('show'), SEEK_CHAIN_MS),
    );
  };

  const handleSeekTap = (side: 'left' | 'right') => {
    const video = state.video;
    if (!video) return;
    const now = performance.now();
    const activeSeekSequence =
      recentSeekSequence && recentSeekSequence.expiresAtMs > now ? recentSeekSequence : null;
    const totalSeekSeconds = calculateCumulativeSeekSeconds(activeSeekSequence, side);
    recentSeekSequence = { side, totalSeekSeconds, expiresAtMs: now + SEEK_CHAIN_MS };
    seekBySeconds(video, side === 'left' ? -SEEK_STEP_SECONDS : SEEK_STEP_SECONDS);
    showSeekFeedback(side, totalSeekSeconds);
  };

  function showSpeedFeedback(message: string, readyToRelease = false) {
    clearTimeout(hideSpeedFeedbackTimer);
    playbackRateBadge.textContent = message;
    playbackRateBadge.classList.toggle('ready-to-release', readyToRelease);
    playbackRateBadge.hidden = false;
  }

  function updateSpeedPrompt(readyToRelease: boolean) {
    const nextGesture = readyToRelease ? 'release' : 'pull';
    if (speedGesture === nextGesture) return;
    speedGesture = nextGesture;
    const action = readyToRelease ? 'Release' : 'Pull down';
    const operation = state.isPlaybackSpeedLocked ? 'unlock' : 'lock';
    showSpeedFeedback(`${action} to ${operation} 2x speed`, readyToRelease);
  }

  function confirmSpeedChange() {
    const previousRate = state.playbackRateBeforeLongPress;
    if (previousRate === undefined) return;
    if (state.isPlaybackSpeedLocked) {
      restoreSelectedPlaybackRate();
      showSpeedFeedback(`Back to ${previousRate}×`);
    } else {
      state.isPlaybackSpeedLocked = true;
      showSpeedFeedback('2x speed locked');
    }
    hideSpeedFeedbackTimer = setTimeout(() => {
      playbackRateBadge.hidden = true;
    }, SPEED_FEEDBACK_DURATION_MS);
  }

  const restoreSelectedPlaybackRate = () => {
    clearTimeout(longPressTimer);
    if (state.playbackRateBeforeLongPress === undefined) return false;
    playbackRateBadge.hidden = true;
    state.isPlaybackSpeedLocked = false;
    speedGesture = null;
    if (state.video) state.video.playbackRate = state.playbackRateBeforeLongPress;
    state.playbackRateBeforeLongPress = undefined;
    return true;
  };

  // Finish the temporary boost before Media Chrome applies a menu or keyboard choice.
  controller.addEventListener(
    'mediaplaybackraterequest',
    (event) => {
      // The menu echoes rate changes when its selected item updates.
      const requestedPlaybackRate = Number((event as CustomEvent).detail);
      const isMenuSyncEvent =
        event.target !== controller && requestedPlaybackRate === state.video?.playbackRate;
      if (isMenuSyncEvent) return;
      if (restoreSelectedPlaybackRate()) suppressTap = true;
    },
    { capture: true },
  );

  const handleTouchTap = (event: PointerEvent) => {
    const gestureBounds = gestureLayer.getBoundingClientRect();
    const tapZone = getTapZone(event.clientX - gestureBounds.left, gestureBounds.width);

    // Each additional tap seeks again while the indicator is visible.
    if (
      tapZone !== 'center' &&
      recentSeekSequence &&
      recentSeekSequence.expiresAtMs > performance.now()
    ) {
      handleSeekTap(tapZone);
      return;
    }

    if (singleTapTimer !== undefined) {
      clearTimeout(singleTapTimer);
      singleTapTimer = undefined;
      if (tapZone === 'center') toggleFullscreen(controller);
      else handleSeekTap(tapZone);
      return;
    }

    singleTapTimer = setTimeout(() => {
      singleTapTimer = undefined;
      togglePlayerControls();
    }, DOUBLE_TAP_MS);
  };

  function startSpeedGesture() {
    const video = state.video;
    if (!video || !pointerStart || suppressTap) return;
    if (!state.isPlaybackSpeedLocked) {
      if (video.paused) return;
      state.playbackRateBeforeLongPress = video.playbackRate;
    }
    video.playbackRate = LONG_PRESS_PLAYBACK_RATE;
    suppressTap = true;
    updateSpeedPrompt(false);
  }

  gestureLayer.addEventListener('pointerdown', (event) => {
    if (pointerStart || event.button > 0) return;
    lastPointerType = event.pointerType;
    if (event.pointerType !== 'mouse') event.stopPropagation();
    pointerStart = {
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
    };
    suppressTap = false;
    if (event.isTrusted) gestureLayer.setPointerCapture(event.pointerId);
    longPressTimer = setTimeout(startSpeedGesture, LONG_PRESS_MS);
  });

  gestureLayer.addEventListener('pointermove', (event) => {
    if (!pointerStart || event.pointerId !== pointerStart.id) return;
    if (event.pointerType !== 'mouse') event.stopPropagation();
    const horizontalDistance = Math.abs(event.clientX - pointerStart.x);
    const verticalOffset = event.clientY - pointerStart.y;
    if (Math.hypot(horizontalDistance, verticalOffset) > MOVE_TOLERANCE_PX) {
      suppressTap = true;
      clearTimeout(longPressTimer);
    }

    // A locked speed can also be unlocked with a direct downward drag.
    const pullingDown = verticalOffset > MOVE_TOLERANCE_PX && verticalOffset > horizontalDistance;
    if (!speedGesture && !(state.isPlaybackSpeedLocked && pullingDown)) return;
    updateSpeedPrompt(pullingDown && verticalOffset >= SPEED_LOCK_DISTANCE_PX);
  });

  gestureLayer.addEventListener('click', () => {
    if (lastPointerType === 'mouse' && !suppressTap && state.video) togglePlay(state.video);
  });

  gestureLayer.addEventListener('pointerup', (event) => {
    if (!pointerStart || event.pointerId !== pointerStart.id) return;
    clearTimeout(longPressTimer);
    pointerStart = null;
    if (speedGesture === 'release') confirmSpeedChange();
    else if (speedGesture === 'pull') {
      if (!state.isPlaybackSpeedLocked) restoreSelectedPlaybackRate();
      playbackRateBadge.hidden = true;
    }
    speedGesture = null;
    if (event.pointerType === 'mouse') return;
    event.stopPropagation();
    if (!suppressTap) handleTouchTap(event);
  });

  const cancelPointerGesture = () => {
    if (!pointerStart) return;
    clearTimeout(longPressTimer);
    if (!state.isPlaybackSpeedLocked) restoreSelectedPlaybackRate();
    speedGesture = null;
    playbackRateBadge.hidden = true;
    pointerStart = null;
    suppressTap = true;
  };

  for (const eventName of ['pointercancel', 'lostpointercapture'] as const) {
    gestureLayer.addEventListener(eventName, (event) => {
      if (pointerStart?.id === event.pointerId) cancelPointerGesture();
    });
  }
  window.addEventListener('blur', cancelPointerGesture);

  // Double-click is mouse-only; touch double-taps are handled above.
  gestureLayer.addEventListener('dblclick', () => {
    if (lastPointerType === 'mouse' && !suppressTap) toggleFullscreen(controller);
  });

  gestureLayer.addEventListener('contextmenu', (event) => {
    if (speedGesture !== null || window.matchMedia('(pointer: coarse)').matches) {
      event.preventDefault();
    }
  });

  setupOrientationLock(controller);
}
