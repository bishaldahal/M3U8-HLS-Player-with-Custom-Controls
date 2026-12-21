import { ext } from '../../lib/browser';
import {
  NO_REPEAT_ACTIONS,
  SHORTCUTS_KEY,
  buildKeyMap,
  defaultBindings,
  loadShortcutBindings,
  nextPlaybackRate,
  parseStoredBindings,
  renderShortcuts,
  type ShortcutAction,
  type ShortcutBindings,
} from '../../lib/shortcuts';
import { getLivePositionForPlayableFraction, getMergedLivePlaybackRanges } from './live-timeline';
import { isDrmPopupOpen } from './drm';
import { isLive, state } from './state';
import type { StreamVideoElement } from './types';

const ASSUMED_FRAME_RATE = 48;

let keyMap = buildKeyMap(defaultBindings());

function isTypingInInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** media-chrome controls (sliders, menus, buttons) declare the keys they handle themselves. */
function isKeyUsedByTarget(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const used =
    target.getAttribute('keysused')?.split(' ') ??
    (target as HTMLElement & { keysUsed?: string[] }).keysUsed ??
    [];
  return used.some((k) => (k === 'Space' ? ' ' : k) === key);
}

function seekToPosition(video: HTMLVideoElement, targetTimeSeconds: number): void {
  if (!Number.isFinite(targetTimeSeconds)) return;
  video.currentTime = targetTimeSeconds;
  // Play can fire before seeked, so invalidate the old pause position immediately.
  state.resumePositionSeconds = video.currentTime;
}

export function seekToPlaybackFraction(video: StreamVideoElement, playbackFraction: number): void {
  if (!isLive()) {
    seekToPosition(video, video.duration * playbackFraction);
    return;
  }
  // The first segment of a sliding HLS playlist can expire during the seek.
  // Start at the oldest retained footage so hls.js doesn't jump back to live.
  if (
    playbackFraction === 0 &&
    state.streamType === 'hls' &&
    video.api?.latestLevelDetails?.type !== 'EVENT' &&
    video.buffered.length > 0
  ) {
    seekToPosition(video, video.buffered.start(0));
    return;
  }
  const playableRanges = getMergedLivePlaybackRanges(video);
  const targetTimeSeconds = getLivePositionForPlayableFraction(playableRanges, playbackFraction);
  if (targetTimeSeconds !== undefined) seekToPosition(video, targetTimeSeconds);
}

export function seekBySeconds(video: HTMLVideoElement, offsetSeconds: number): void {
  seekToPosition(video, video.currentTime + offsetSeconds);
}

function seekToEnd(video: HTMLVideoElement): void {
  if (!isLive()) {
    seekToPosition(video, video.duration);
  } else if (video.buffered.length > 0) {
    seekToPosition(video, video.buffered.end(video.buffered.length - 1));
  }
}

function toggleFullscreen(controller: HTMLElement): void {
  if (document.fullscreenElement) void document.exitFullscreen?.();
  else void controller.requestFullscreen?.();
}

function dispatchMediaRequest(controller: HTMLElement, type: string, detail?: number): void {
  controller.dispatchEvent(new CustomEvent(type, { composed: true, bubbles: true, detail }));
}

const PLAYBACK_RATE_KEY_BY_ACTION: Partial<Record<ShortcutAction, string>> = {
  speedDownSmall: '<',
  speedUpSmall: '>',
  speedDown: '-',
  speedUp: '+',
};

function runPlayerAction(
  action: ShortcutAction,
  video: HTMLVideoElement,
  controller: HTMLElement,
): void {
  switch (action) {
    case 'togglePlay':
      dispatchMediaRequest(controller, video.paused ? 'mediaplayrequest' : 'mediapauserequest');
      break;
    case 'seekStart':
      seekToPlaybackFraction(video, 0);
      break;
    case 'seekEnd':
      seekToEnd(video);
      break;
    case 'seekBack10':
      seekBySeconds(video, -10);
      break;
    case 'seekForward10':
      seekBySeconds(video, 10);
      break;
    case 'seekBack5':
      seekBySeconds(video, -5);
      break;
    case 'seekForward5':
      seekBySeconds(video, 5);
      break;
    case 'speedDownSmall':
    case 'speedUpSmall':
    case 'speedDown':
    case 'speedUp': {
      const selectedPlaybackRate = state.isPlaybackSpeedLocked
        ? video.playbackRate
        : (state.playbackRateBeforeLongPress ?? video.playbackRate);
      const speedKey = PLAYBACK_RATE_KEY_BY_ACTION[action]!;
      dispatchMediaRequest(
        controller,
        'mediaplaybackraterequest',
        nextPlaybackRate(selectedPlaybackRate, speedKey),
      );
      break;
    }
    case 'volumeUp':
      video.volume = Math.min(video.volume + 0.1, 1);
      break;
    case 'volumeDown':
      video.volume = Math.max(video.volume - 0.1, 0);
      break;
    case 'toggleMute':
      dispatchMediaRequest(
        controller,
        video.muted || video.volume === 0 ? 'mediaunmuterequest' : 'mediamuterequest',
      );
      break;
    case 'prevFrame':
    case 'nextFrame':
      video.pause();
      seekBySeconds(video, (action === 'prevFrame' ? -1 : 1) / ASSUMED_FRAME_RATE);
      break;
    case 'toggleFullscreen':
      toggleFullscreen(controller);
      break;
    case 'toggleCaptions':
      dispatchMediaRequest(controller, 'mediatogglesubtitlesrequest');
      break;
    case 'enterPip':
      void video.requestPictureInPicture?.();
      break;
    case 'exitPip':
      if (document.pictureInPictureElement) void document.exitPictureInPicture?.();
      break;
    case 'toggleShortcuts':
      // Handled at document level so it also works while the panel has focus.
      break;
  }
}

function shouldIgnore(event: KeyboardEvent): boolean {
  return (
    event.defaultPrevented ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    isDrmPopupOpen() ||
    isTypingInInput(event.target)
  );
}

function handlePlayerKey(event: KeyboardEvent, controller: HTMLElement): void {
  const video = state.video;
  if (!video || shouldIgnore(event) || isKeyUsedByTarget(event.target, event.key)) return;

  if (/^[0-9]$/.test(event.key)) {
    event.preventDefault();
    seekToPlaybackFraction(video, Number(event.key) / 10);
    return;
  }

  const action = keyMap.get(event.key);
  if (!action || action === 'toggleShortcuts') return;
  event.preventDefault();
  if (event.repeat && NO_REPEAT_ACTIONS.has(action)) return;
  runPlayerAction(action, video, controller);
}

export function setupKeyboard(controller: HTMLElement): void {
  const modal = document.getElementById('keyboard-shortcuts')!;
  const list = document.getElementById('shortcuts-list')!;

  const applyBindings = (bindings: ShortcutBindings) => {
    keyMap = buildKeyMap(bindings);
    list.replaceChildren(renderShortcuts(bindings));
  };
  applyBindings(defaultBindings());
  void loadShortcutBindings().then(applyBindings);
  ext?.storage?.onChanged?.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[SHORTCUTS_KEY]) {
      applyBindings(parseStoredBindings(changes[SHORTCUTS_KEY].newValue));
    }
  });

  // Our handler owns every key, so media-chrome's built-in hotkeys must not fire as well.
  controller.setAttribute('nohotkeys', '');
  (controller as HTMLElement & { disableHotkeys?: () => void }).disableHotkeys?.();

  const setModalOpen = (open: boolean) => {
    modal.hidden = !open;
  };

  document.addEventListener('keydown', (event) => {
    if (isDrmPopupOpen() || isTypingInInput(event.target)) return;
    if (event.key === 'Escape') setModalOpen(false);
    else if (
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      !event.repeat &&
      keyMap.get(event.key) === 'toggleShortcuts'
    ) {
      event.preventDefault();
      setModalOpen(Boolean(modal.hidden));
    } else if (
      modal.hidden &&
      (event.target === document.body || event.target === document.documentElement) &&
      !document.querySelector('.overlay')
    ) {
      // Closing the rendition menu can leave focus on the page outside the controller.
      handlePlayerKey(event, controller);
    }
  });

  document.getElementById('close-shortcuts')!.addEventListener('click', () => setModalOpen(false));

  controller.addEventListener('keydown', (event) => handlePlayerKey(event, controller));
}
