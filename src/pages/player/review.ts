import { actionIcon } from '../../lib/action-icon';
import { ext, reviewDestination } from '../../lib/browser';
import { canShowReviewPrompt, dismissReviewPrompt, snoozeReviewPrompt } from '../../lib/review';
import type { StreamVideoElement } from './types';

const MIN_PLAYED_SECONDS = 30;
const PAUSE_DELAY_MS = 700;

// A seek or restored history position shouldn't count as time watched.
export function hasPlayedEnough(ranges: TimeRanges): boolean {
  let seconds = 0;
  for (let i = 0; i < ranges.length; i++) {
    seconds += ranges.end(i) - ranges.start(i);
    if (seconds >= MIN_PLAYED_SECONDS) return true;
  }
  return false;
}

export function setupReviewPrompt(video: StreamVideoElement): void {
  const destination = reviewDestination(ext.runtime.id, navigator.userAgent);
  if (!destination || ext.extension?.inIncognitoContext || !canShowReviewPrompt()) return;

  const prompt = document.getElementById('review-prompt')!;
  const link = prompt.querySelector('a')!;
  const close = prompt.querySelector('.review-close')!;
  link.href = destination.url;
  link.title = `Leave a review on ${destination.store}`;
  link.setAttribute('aria-label', link.title);
  close.append(actionIcon('close'));

  let timer: ReturnType<typeof setTimeout> | undefined;
  function hide() {
    clearTimeout(timer);
    prompt.hidden = true;
  }

  function show() {
    if (
      !video.paused ||
      video.error ||
      video.seeking ||
      document.hidden ||
      document.fullscreenElement ||
      document.pictureInPictureElement ||
      window.innerHeight < 340 ||
      document.querySelector('dialog[open], .overlay') ||
      !canShowReviewPrompt()
    )
      return;
    // Start the cooldown on display so closing the tab or resuming also snoozes it.
    if (!snoozeReviewPrompt()) return;
    prompt.hidden = false;
    video.removeEventListener('pause', schedule);
  }

  function schedule() {
    clearTimeout(timer);
    if (hasPlayedEnough((video.nativeEl ?? video).played)) {
      timer = setTimeout(show, PAUSE_DELAY_MS);
    }
  }

  video.addEventListener('pause', schedule);
  video.addEventListener('play', hide);
  video.addEventListener('error', hide);
  link.addEventListener('click', dismissReviewPrompt);
  prompt.querySelector('.review-decline')!.addEventListener('click', snoozeReviewPrompt);
  for (const action of prompt.querySelectorAll('button, a')) action.addEventListener('click', hide);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !prompt.hidden) hide();
  });
}
