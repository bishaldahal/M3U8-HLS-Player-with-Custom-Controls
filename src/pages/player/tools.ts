import './tools.css';
import { actionIcon } from '../../lib/action-icon';
import { saveSettings, type PlayerSettings } from '../../lib/settings';
import { formatFrameTime, formatTime } from '../../lib/time';
import { trackFrames } from './frames';
import type { PlaybackSpeed } from './playback-speed';
import { setupRepeat } from './repeat';
import { jumpPosition, parseTimestamp, seekToPosition } from './seeking';
import { setupSilence } from './silence';
import { isLive } from './state';
import type { Notify, StreamVideoElement } from './types';
import { captureFrame, setupLayout } from './video-layout';

export type PlaybackTools = ReturnType<typeof setupPlaybackTools>;

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function setupNotifications(): Notify {
  const feedback = byId('tool-feedback');
  const message = byId('tool-message');
  const dismiss = byId<HTMLButtonElement>('dismiss-feedback');
  const countdown = byId('tool-countdown');
  const canHover = matchMedia('(hover: hover)');
  let timer: Animation | undefined;

  function clear() {
    timer?.cancel();
    timer = undefined;
    message.replaceChildren();
    dismiss.hidden = true;
    delete feedback.dataset.kind;
  }

  function updateTimer() {
    if ((canHover.matches && feedback.matches(':hover')) || dismiss.matches(':focus'))
      timer?.pause();
    else timer?.play();
  }

  dismiss.append(actionIcon('close'));
  dismiss.onclick = clear;
  dismiss.onfocus = dismiss.onblur = updateTimer;
  feedback.onmouseenter = feedback.onmouseleave = updateTimer;

  return (text, icon, kind = 'success') => {
    timer?.cancel();
    feedback.dataset.kind = kind;
    const label = document.createElement('span');
    label.textContent = text;
    message.replaceChildren(actionIcon(icon), label);
    dismiss.hidden = false;
    const duration = kind === 'error' || kind === 'warning' || text.length > 48 ? 6000 : 4000;
    timer = countdown.animate({ transform: ['scaleX(1)', 'scaleX(0)'] }, duration);
    timer.onfinish = clear;
    updateTimer();
  };
}

function setupSleepTimer(video: HTMLVideoElement, notify: Notify) {
  const minutes = byId<HTMLInputElement>('sleep-minutes');
  const status = byId('timer-status');
  const start = byId('start-timer');
  const cancel = byId<HTMLButtonElement>('stop-timer');
  let timer: number;
  let deadline: number;

  function stop() {
    clearInterval(timer);
    start.textContent = 'Start';
    cancel.disabled = true;
    status.textContent = '';
  }

  function tick() {
    const remaining = Math.ceil((deadline - Date.now()) / 1000);
    if (remaining > 0) {
      status.textContent = formatTime(remaining);
      return;
    }
    stop();
    video.pause();
    notify('Sleep timer paused playback.', 'timer');
  }

  cancel.onclick = () => {
    stop();
    notify('Sleep timer cancelled.', 'timer');
  };
  byId('timer-form').onsubmit = (event) => {
    event.preventDefault();
    const delay = minutes.valueAsNumber;
    notify(`Playback will pause in ${delay} min.`, 'timer');
    clearInterval(timer);
    deadline = Date.now() + delay * 60000;
    start.textContent = 'Restart';
    cancel.disabled = false;
    timer = window.setInterval(tick, 1000);
    tick();
  };
}

function setupFrameSteps(video: StreamVideoElement, settings: PlayerSettings, notify: Notify) {
  const stepSize = byId<HTMLInputElement>('frame-step');
  const fps = byId<HTMLInputElement>('frame-fps');
  const error = byId('frame-error');
  const summary = byId('frame-summary');
  const frameTarget = trackFrames(video);
  let { frameStep, frameRateOverride } = settings;

  function showFrameSettings() {
    stepSize.value = String(frameStep);
    fps.value = frameRateOverride ? String(frameRateOverride) : '';
    const count = frameStep === 1 ? '1 frame' : `${frameStep} frames`;
    summary.textContent = frameRateOverride ? `${count} · ${frameRateOverride} fps` : count;
  }

  function saveFrameSettings() {
    if (!stepSize.validity.valid || !fps.validity.valid) {
      error.textContent = !stepSize.validity.valid
        ? `Enter 1–120 whole frames. Restored ${frameStep}.`
        : `Enter 1–240 FPS or leave blank. Restored ${frameRateOverride || 'Auto'}.`;
      showFrameSettings();
      return;
    }
    error.textContent = '';
    frameStep = stepSize.valueAsNumber;
    frameRateOverride = Number(fps.value);
    showFrameSettings();
    void saveSettings({ frameStep, frameRateOverride }).catch(() => {
      error.textContent = 'Frame settings apply here but could not be saved.';
    });
  }

  function step(direction: number) {
    if (video.readyState < 1) return notify('Wait for the video to load.', 'timer', 'warning');
    const target = frameTarget(direction * frameStep, frameRateOverride);
    seekToPosition(video, Math.max(0, target));
    notify(
      `${direction < 0 ? 'Back' : 'Forward'} to ${formatFrameTime(video.currentTime)}`,
      direction < 0 ? 'frameBack' : 'frameForward',
      'info',
    );
  }

  const prevFrame = () => step(-1);
  const nextFrame = () => step(1);
  showFrameSettings();
  stepSize.oninput = fps.oninput = () => (error.textContent = '');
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
  const jumpError = byId('jump-error');
  const time = byId<HTMLInputElement>('jump-time');
  const button = byId<HTMLElement & { handleClick(): void }>('tools-button');
  const notify = setupNotifications();

  function open() {
    byId('live-jump').hidden = !isLive();
    if (dialog.open) return;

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

  // Reveal fresh feedback without moving focus or following countdown ticks.
  const revealFeedback = new MutationObserver((changes) => {
    if (!dialog.open) return;
    for (const { target } of changes) {
      if (!(target instanceof HTMLElement) || !target.textContent) continue;
      if (target.id === 'silence-status' && target.dataset.kind === 'info') continue;
      target.scrollIntoView({ block: 'nearest' });
    }
  });
  for (const message of dialog.querySelectorAll('.tool-error, #loop-status, #silence-status')) {
    revealFeedback.observe(message, { childList: true });
  }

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

  time.oninput = () => {
    time.removeAttribute('aria-invalid');
    jumpError.textContent = '';
  };
  byId('jump-form').onsubmit = (event) => {
    event.preventDefault();
    const seconds = parseTimestamp(time.value);
    if (seconds === undefined) {
      time.setAttribute('aria-invalid', 'true');
      jumpError.textContent = 'Enter a time like 02:30 or 1:02:30.';
      time.focus();
      time.select();
      return;
    }
    const live = isLive();
    const target = jumpPosition(video, seconds, live);
    if (target === undefined)
      return notify('Can’t seek yet. Try again shortly.', 'jump', 'warning');
    seekToPosition(video, target);
    dialog.close();
    if (live) {
      const start = jumpPosition(video, 0, true) ?? 0;
      notify(`Jumped ${formatTime(target - start)} into the stream.`, 'jump');
    } else if (target < seconds) {
      notify(`Jumped to the end at ${formatTime(target)}.`, 'jump', 'warning');
    } else {
      notify(`Jumped to ${formatTime(target)} of ${formatTime(video.duration)}.`, 'jump');
    }
  };

  const capture = byId<HTMLButtonElement>('capture-frame');
  capture.onclick = async () => {
    if (capture.ariaBusy === 'true') return;
    capture.ariaBusy = 'true';
    try {
      const filename = await captureFrame(video);
      notify(`Downloading ${filename}`, 'camera');
    } catch (error) {
      if (error instanceof DOMException)
        notify('Browser blocked frame capture.', 'camera', 'error');
      else
        notify(error instanceof Error ? error.message : 'Could not save frame.', 'camera', 'error');
    } finally {
      capture.ariaBusy = 'false';
    }
  };

  const frames = setupFrameSteps(video, settings, notify);
  const repeat = setupRepeat(video, notify);
  setupSleepTimer(video, notify);
  const cycleVideoSizing = setupLayout(video, controller, dialog, notify);
  setupSilence(video, speed, notify);

  return {
    ...repeat,
    ...frames,
    cycleVideoSizing,
    playbackTools: toggle,
    jumpToTime() {
      open();
      time.focus();
      time.select();
    },
  };
}
