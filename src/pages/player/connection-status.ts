import { isPlaybackErrorUIVisible } from './errors';
import type { HlsError, StreamVideoElement } from './types';

// Short stalls resolve on their own, so do not flash a message for them.
const MESSAGE_DELAY_MS = 500;

/** Explains why the picture is missing or frozen while the stream loads or reconnects. */
export function createConnectionStatus(video: StreamVideoElement) {
  const element = document.getElementById('connection-status')!;
  let message = '';
  let renderTimer: ReturnType<typeof setTimeout> | undefined;

  function render() {
    clearTimeout(renderTimer);
    renderTimer = undefined;
    // Retries can succeed while buffered video is still playing, so only report a visible stall.
    const isStalled = video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
    const text = isStalled && !isPlaybackErrorUIVisible() ? message : '';
    // Rewriting the same text would make screen readers announce it again.
    if (element.textContent !== text) element.textContent = text;
    element.hidden = !text;
  }

  /** Waits before the message first appears; later changes to it are immediate. */
  function scheduleRender() {
    if (element.hidden) renderTimer ??= setTimeout(render, MESSAGE_DELAY_MS);
    else render();
  }

  function show(text: string) {
    message = text;
    scheduleRender();
  }

  function clear() {
    message = '';
    render();
  }

  video.addEventListener('waiting', scheduleRender);
  video.addEventListener('canplay', clear);
  video.addEventListener('playing', clear);
  show('Loading stream…');

  return {
    clear,
    /** The player is restarting a stream that hls.js gave up on. */
    showReconnecting(attempt: number, limit: number) {
      show(limit > 1 ? `Reconnecting… (${attempt} of ${limit})` : 'Reconnecting…');
    },
    /** hls.js is retrying a failed request by itself. */
    showRequestRetry({ response }: HlsError) {
      const status = response?.code;
      const isRefused = status === 401 || status === 403;
      show(
        isRefused
          ? `The server refused the request (HTTP ${status}). Retrying…`
          : 'Connection problem. Retrying…',
      );
    },
  };
}
