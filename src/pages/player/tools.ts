import './tools.css';
import { saveSettings, type PlayerSettings } from '../../lib/settings';
import { formatTime } from '../../lib/time';
import { trackFrames } from './frames';
import type { PlaybackSpeed } from './playback-speed';
import { setupRepeat } from './repeat';
import { jumpPosition, parseTimestamp, seekToPosition } from './seeking';
import { setupSilence } from './silence';
import { isLive } from './state';
import type { StreamVideoElement } from './types';
import { captureFrame, setupLayout } from './video-layout';

export type PlaybackTools = ReturnType<typeof setupPlaybackTools>;

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function setupSleepTimer(video: HTMLVideoElement, notify: (text: string) => void) {
  const minutes = byId<HTMLInputElement>('sleep-minutes');
  const status = byId('timer-status');
  const cancel = byId<HTMLButtonElement>('stop-timer');
  let timer: number;
  let deadline: number;

  function stop() {
    clearInterval(timer);
    cancel.disabled = true;
    status.textContent = 'Timer off';
  }

  function tick() {
    const remaining = Math.ceil((deadline - Date.now()) / 1000);
    if (remaining > 0) {
      status.textContent = 'Pausing in ' + formatTime(remaining);
      return;
    }
    stop();
    video.pause();
    notify('Sleep timer finished');
  }

  cancel.onclick = stop;
  byId('timer-form').onsubmit = (event) => {
    event.preventDefault();
    clearInterval(timer);
    deadline = Date.now() + minutes.valueAsNumber * 60000;
    cancel.disabled = false;
    timer = window.setInterval(tick, 1000);
    tick();
  };
}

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
  speed: PlaybackSpeed,
  settings: PlayerSettings,
) {
  const dialog = byId<HTMLDialogElement>('playback-tools');
  const feedback = byId('tool-feedback');
  const status = byId('tools-status');
  const time = byId<HTMLInputElement>('jump-time');
  const button = byId<HTMLElement & { handleClick(): void }>('tools-button');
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
    byId('live-jump').hidden = !isLive();
    if (dialog.open) return;
    status.textContent = '';

    const menu = controller.querySelector<HTMLElement>('[role="menu"]:not([hidden])');
    if (menu) menu.hidden = true;
    dialog.show();
    button.setAttribute('aria-expanded', 'true');
  }

  function toggle() {
    if (dialog.open) dialog.close();
    else open();
  }

  button.handleClick = toggle;
  byId('tools-close').onclick = () => dialog.close();
  dialog.onclose = () => button.setAttribute('aria-expanded', String(dialog.open));

  controller.addEventListener('toggle', ({ target }) => {
    if (dialog.open && target instanceof HTMLElement && target.role === 'menu' && !target.hidden) {
      dialog.close();
    }
  });

  for (const section of dialog.querySelectorAll('details')) {
    section.ontoggle = () => {
      if (
        section.open &&
        section.getBoundingClientRect().bottom > dialog.getBoundingClientRect().bottom
      ) {
        section.scrollIntoView({ block: 'start' });
      }
    };
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && dialog.open && !document.querySelector(':modal')) {
      event.preventDefault();
      dialog.close();
    }
  });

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
  setupSleepTimer(video, notify);
  setupLayout(video, controller, dialog);
  setupSilence(video, speed, notify);

  return {
    ...repeat,
    ...frames,
    playbackTools: toggle,
    jumpToTime() {
      open();
      time.focus();
      time.select();
    },
  };
}
