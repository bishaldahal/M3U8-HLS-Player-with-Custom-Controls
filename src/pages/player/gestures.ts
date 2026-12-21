import { seekBySeconds } from './keyboard';
import { state } from './state';

export type TapZone = 'left' | 'center' | 'right';

export const SEEK_STEP_SECONDS = 10;
const DOUBLE_TAP_MS = 280;
const SEEK_CHAIN_MS = 800;
const LONG_PRESS_MS = 450;
const LONG_PRESS_PLAYBACK_RATE = 2;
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
  let suppressTap = false;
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

  const endTemporarySpeedBoost = () => {
    clearTimeout(longPressTimer);
    if (state.playbackRateBeforeLongPress === undefined) return false;
    if (state.video) state.video.playbackRate = state.playbackRateBeforeLongPress;
    state.playbackRateBeforeLongPress = undefined;
    playbackRateBadge.hidden = true;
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
      if (endTemporarySpeedBoost()) suppressTap = true;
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

  gestureLayer.addEventListener('pointerdown', (event) => {
    lastPointerType = event.pointerType;
    if (event.pointerType === 'mouse') return;
    event.stopPropagation();
    pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    suppressTap = false;
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(() => {
      const video = state.video;
      if (!video || video.paused || suppressTap) return;
      if (state.playbackRateBeforeLongPress !== undefined) return;
      state.playbackRateBeforeLongPress = video.playbackRate;
      video.playbackRate = LONG_PRESS_PLAYBACK_RATE;
      playbackRateBadge.hidden = false;
    }, LONG_PRESS_MS);
  });

  gestureLayer.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || !pointerStart) return;
    if (event.pointerId !== pointerStart.id) return;
    event.stopPropagation();
    if (
      Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > MOVE_TOLERANCE_PX
    ) {
      suppressTap = true;
      if (state.playbackRateBeforeLongPress === undefined) clearTimeout(longPressTimer);
    }
  });

  gestureLayer.addEventListener('click', () => {
    if (lastPointerType === 'mouse' && state.video) togglePlay(state.video);
  });

  gestureLayer.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') return;
    event.stopPropagation();
    const wasSpeedBoostActive = endTemporarySpeedBoost();
    pointerStart = null;
    if (!wasSpeedBoostActive && !suppressTap) handleTouchTap(event);
  });

  gestureLayer.addEventListener('pointercancel', () => {
    endTemporarySpeedBoost();
    pointerStart = null;
  });

  // Double-click is mouse-only; touch double-taps are handled above.
  gestureLayer.addEventListener('dblclick', () => {
    if (lastPointerType === 'mouse') toggleFullscreen(controller);
  });

  gestureLayer.addEventListener('contextmenu', (event) => {
    if (
      state.playbackRateBeforeLongPress !== undefined ||
      window.matchMedia('(pointer: coarse)').matches
    ) {
      event.preventDefault();
    }
  });

  setupOrientationLock(controller);
}
