import './tools.css';
import { saveSettings, type PlayerSettings } from '../../lib/settings';
import { trackFrames } from './frames';
import { setupRepeat } from './repeat';
import { jumpPosition, parseTimestamp, seekToPosition } from './seeking';
import { isLive } from './state';
import type { StreamVideoElement } from './types';
import { captureFrame, setupLayout } from './video-layout';

export type PlaybackTools = ReturnType<typeof setupPlaybackTools>;

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function setupFrameSteps(
  video: StreamVideoElement,
  settings: PlayerSettings,
  notify: (message: string) => void,
) {
  const stepSize = byId<HTMLInputElement>('frame-step');
  const fps = byId<HTMLInputElement>('frame-fps');
  const frameTarget = trackFrames(video);
  stepSize.value = String(settings.frameStep);
  fps.value = settings.frameRateOverride ? String(settings.frameRateOverride) : '';

  function saveFrameSettings() {
    if (!stepSize.reportValidity() || !fps.reportValidity()) return;
    const frameStep = stepSize.valueAsNumber;
    const frameRateOverride = Number(fps.value);
    void saveSettings({ frameStep, frameRateOverride }).catch(() =>
      notify('Could not save frame settings.'),
    );
  }

  function step(direction: number) {
    if (!stepSize.reportValidity() || !fps.reportValidity()) return;
    const target = frameTarget(direction * stepSize.valueAsNumber, Number(fps.value));
    seekToPosition(video, Math.max(0, target));
  }

  const prevFrame = () => step(-1);
  const nextFrame = () => step(1);
  stepSize.onchange = fps.onchange = saveFrameSettings;
  byId('step-back').onclick = prevFrame;
  byId('step-forward').onclick = nextFrame;

  return { prevFrame, nextFrame };
}

export function setupPlaybackTools(
  controller: HTMLElement,
  video: StreamVideoElement,
  settings: PlayerSettings,
) {
  const dialog = byId<HTMLDialogElement>('playback-tools');
  const feedback = byId('tool-feedback');
  const status = byId('tools-status');
  const time = byId<HTMLInputElement>('jump-time');
  let hideFeedback: number;

  function notify(message: string) {
    if (dialog.open) {
      status.textContent = message;
      return;
    }
    feedback.textContent = message;
    feedback.hidden = false;
    clearTimeout(hideFeedback);
    hideFeedback = window.setTimeout(() => (feedback.hidden = true), 2400);
  }

  function open() {
    status.textContent = '';
    byId('live-jump').hidden = !isLive();
    dialog.showModal();
  }

  byId<HTMLElement & { handleClick(): void }>('tools-button').handleClick = open;
  byId('tools-close').onclick = () => dialog.close();
  dialog.onclick = (event) => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) dialog.close();
  };

  byId('jump-form').onsubmit = (event) => {
    event.preventDefault();
    const seconds = parseTimestamp(time.value);
    if (seconds === undefined) return notify('Enter mm:ss or hh:mm:ss.');
    const target = jumpPosition(video, seconds, isLive());
    if (target === undefined) return notify('No playable range yet.');
    seekToPosition(video, target);
    dialog.close();
  };

  byId('capture-frame').onclick = async () => {
    try {
      await captureFrame(video);
      notify('PNG download started.');
    } catch (error) {
      if (error instanceof DOMException) notify('The browser blocked capture of this video.');
      else notify(error instanceof Error ? error.message : 'Could not save frame.');
    }
  };

  const frames = setupFrameSteps(video, settings, notify);
  const repeat = setupRepeat(video, notify);
  setupLayout(video, controller, dialog);

  return {
    ...repeat,
    ...frames,
    playbackTools: open,
    jumpToTime() {
      open();
      time.focus();
      time.select();
    },
  };
}
