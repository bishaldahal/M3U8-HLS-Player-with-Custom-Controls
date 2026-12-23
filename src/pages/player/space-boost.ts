import { SPEED_HOLD_MS, type PlaybackSpeed } from './playback-speed';

export function setupSpaceBoost(
  controller: HTMLElement,
  video: HTMLVideoElement,
  speed: PlaybackSpeed,
  toggle: () => void,
) {
  const badge = controller.querySelector<HTMLElement>('.rate-feedback')!;
  const message = controller.querySelector<HTMLElement>('.rate-message')!;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let boosting = false;

  function finish(tap = false) {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    if (!boosting) {
      if (tap) toggle();
      return;
    }
    boosting = false;
    badge.hidden = true;
    speed.end('space');
  }

  window.addEventListener('keyup', (event) => {
    if (event.key === ' ') finish(true);
  });
  window.addEventListener('blur', () => finish());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) finish();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') finish();
  });
  controller.addEventListener('pointerdown', () => finish(), true);
  video.addEventListener('pause', () => finish());
  return () => {
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      if (video.paused || !speed.begin('space')) return;
      boosting = true;
      badge.dataset.stage = 'space';
      message.textContent = video.playbackRate + 'x speed';
      badge.hidden = false;
    }, SPEED_HOLD_MS);
  };
}
