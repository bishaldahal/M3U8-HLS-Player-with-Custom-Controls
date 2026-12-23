import {
  NO_REPEAT_ACTIONS,
  buildKeyMap,
  defaultBindings,
  keyLabel,
  nextPlaybackRate,
  renderShortcuts,
  watchShortcutBindings,
  type ShortcutAction,
  type ShortcutBindings,
} from '../../lib/shortcuts';
import { isDrmPopupOpen } from './drm';
import type { PlaybackSpeed } from './playback-speed';
import { seekBySeconds, seekToEnd, seekToPlaybackFraction } from './seeking';
import { setupSpaceBoost } from './space-boost';
import type { PlaybackTools } from './tools';
import type { StreamVideoElement } from './types';

/** Media Chrome sliders, menus and buttons handle their own navigation keys. */
function controlUsesKey(target: HTMLElement, key: string) {
  const keys =
    target.getAttribute('keysused')?.split(' ') ??
    (target as HTMLElement & { keysUsed?: string[] }).keysUsed ??
    [];
  return keys.includes(key) || (key === ' ' && keys.includes('Space'));
}

export function setupKeyboard(
  controller: HTMLElement,
  video: StreamVideoElement,
  speed: PlaybackSpeed,
  tools: PlaybackTools,
) {
  const modal = document.querySelector<HTMLDialogElement>('#keyboard-shortcuts')!;
  const list = document.getElementById('shortcuts-list')!;

  function request(type: string, detail?: number) {
    controller.dispatchEvent(new CustomEvent(type, { composed: true, bubbles: true, detail }));
  }

  function changeSpeed(key: string) {
    const rate = speed.locked ? video.playbackRate : speed.selected;
    request('mediaplaybackraterequest', nextPlaybackRate(rate, key));
  }

  const actions: Record<ShortcutAction, () => void> = {
    ...tools,
    togglePlay: () => request(video.paused ? 'mediaplayrequest' : 'mediapauserequest'),
    toggleMute: () =>
      request(video.muted || video.volume === 0 ? 'mediaunmuterequest' : 'mediamuterequest'),
    toggleCaptions: () => request('mediatogglesubtitlesrequest'),
    toggleFullscreen() {
      if (document.fullscreenElement) void document.exitFullscreen?.();
      else void controller.requestFullscreen?.();
    },
    toggleShortcuts() {
      if (modal.open) modal.close();
      else modal.showModal();
    },
    seekStart: () => seekToPlaybackFraction(video, 0),
    seekEnd: () => seekToEnd(video),
    seekBack10: () => seekBySeconds(video, -10),
    seekForward10: () => seekBySeconds(video, 10),
    seekBack5: () => seekBySeconds(video, -5),
    seekForward5: () => seekBySeconds(video, 5),
    speedDownSmall: () => changeSpeed('<'),
    speedUpSmall: () => changeSpeed('>'),
    speedDown: () => changeSpeed('-'),
    speedUp: () => changeSpeed('+'),
    volumeUp() {
      video.volume = Math.min(video.volume + 0.1, 1);
    },
    volumeDown() {
      video.volume = Math.max(video.volume - 0.1, 0);
    },
    enterPip: () => video.requestPictureInPicture?.(),
    exitPip() {
      if (document.pictureInPictureElement) void document.exitPictureInPicture?.();
    },
  };

  const pressSpace = setupSpaceBoost(controller, video, speed, actions.togglePlay);
  function applyBindings(bindings: ShortcutBindings) {
    list.replaceChildren(renderShortcuts(bindings));
    for (const hint of controller.querySelectorAll<HTMLElement>('kbd[data-shortcut]')) {
      const action = hint.dataset.shortcut as ShortcutAction;
      const key = bindings[action]?.[0];
      hint.textContent = key ? keyLabel(key) : '';
    }
    return buildKeyMap(bindings);
  }
  let keyMap = applyBindings(defaultBindings());
  void watchShortcutBindings((bindings) => {
    keyMap = applyBindings(bindings);
  });

  controller.setAttribute('nohotkeys', '');
  (controller as HTMLElement & { disableHotkeys?: () => void }).disableHotkeys?.();
  document.getElementById('close-shortcuts')!.onclick = () => modal.close();

  document.addEventListener('keydown', (event) => {
    const { target, key } = event;
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (!(target instanceof HTMLElement) || target.isContentEditable) return;
    if (target.matches('input,textarea,select')) return;
    if (isDrmPopupOpen() || document.querySelector('.overlay')) return;
    if ((key === ' ' || key === 'Enter') && target.matches('button,summary')) return;

    const action = keyMap.get(key);
    // Help can close itself. Other shortcuts only apply on the player or page background.
    if (action !== 'toggleShortcuts') {
      if (modal.open || controlUsesKey(target, key)) return;
      const background = target === document.body || target === document.documentElement;
      if (!background && !controller.contains(target)) return;
    }
    if (/^[0-9]$/.test(key)) {
      event.preventDefault();
      seekToPlaybackFraction(video, Number(key) / 10);
      return;
    }
    if (!action) return;
    event.preventDefault();
    if (event.repeat && NO_REPEAT_ACTIONS.has(action)) return;
    if (key === ' ' && action === 'togglePlay') pressSpace();
    else actions[action]();
  });
}
