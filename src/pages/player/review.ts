import { actionIcon } from '../../lib/action-icon';
import { ext } from '../../lib/browser';
import {
  setupReviewLink,
  nextReviewAt,
  reserveReviewPrompt,
  snoozeReviewPrompt,
} from '../../lib/review';

const PAUSE_DELAY_MS = 700;

function isPlayerIdle(video: HTMLVideoElement): boolean {
  return (
    video.readyState >= HTMLMediaElement.HAVE_METADATA &&
    video.paused &&
    !video.error &&
    !video.seeking &&
    !document.hidden &&
    !document.fullscreenElement &&
    !document.pictureInPictureElement &&
    window.innerHeight >= 340 &&
    !document.querySelector('dialog[open], .overlay')
  );
}

export async function setupReviewPrompt(video: HTMLVideoElement): Promise<void> {
  if (ext.extension?.inIncognitoContext) return;
  const eligibleAt = await nextReviewAt();
  if (eligibleAt === null) return;

  const prompt = document.getElementById('review-prompt')!;
  const link = prompt.querySelector('a')!;
  const close = prompt.querySelector('.review-close')!;
  const decline = prompt.querySelector('.review-decline')!;
  if (!setupReviewLink(link)) return;
  close.append(actionIcon('close'));

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let timer: ReturnType<typeof setTimeout> | undefined;

  function hide() {
    clearTimeout(timer);
    prompt.hidden = true;
    listeners.abort();
  }

  const schedule = () => {
    clearTimeout(timer);
    if (!isPlayerIdle(video)) {
      if (!prompt.hidden) hide();
      return;
    }
    if (!prompt.hidden || Date.now() < eligibleAt) return;
    timer = setTimeout(() => {
      if (isPlayerIdle(video) && reserveReviewPrompt(eligibleAt)) prompt.hidden = false;
    }, PAUSE_DELAY_MS);
  };

  function onKeyDown(event: KeyboardEvent) {
    if (!prompt.hidden && event.key === 'Escape') hide();
  }

  function declineReview() {
    snoozeReviewPrompt();
    hide();
  }

  const mediaEvents = [
    'loadedmetadata',
    'pause',
    'play',
    'error',
    'seeked',
    'leavepictureinpicture',
  ];
  for (const event of mediaEvents) video.addEventListener(event, schedule, options);
  document.addEventListener('visibilitychange', schedule, options);
  document.addEventListener('fullscreenchange', schedule, options);
  window.addEventListener('resize', schedule, options);
  document.addEventListener('keydown', onKeyDown, options);
  close.addEventListener('click', hide, options);
  decline.addEventListener('click', declineReview, options);
  link.addEventListener('click', hide, options);

  // Metadata may already be available when autoplay is blocked.
  schedule();
}
