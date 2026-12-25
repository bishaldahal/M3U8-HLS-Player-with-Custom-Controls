import { isManifestType, safeUrlParse, type MediaType } from '../../lib/stream';
import { createConnectionStatus } from './connection-status';
import {
  buildNetworkFailureMessage,
  clearPlaybackErrorUI,
  createPlaybackErrorTracker,
  getHlsErrorMessage,
  getMediaErrorMessage,
  isPlaybackErrorUIVisible,
  isRecoverableEngineError,
  normalizeErrorMessage,
  showPlaybackErrorUI,
  subscribeToNetworkErrors,
} from './errors';
import { createHlsErrorHandler } from './hls-recovery';
import { resolveLiveResumePosition, getMergedLivePlaybackRanges } from './live-timeline';
import { isLive, state } from './state';
import type { EngineApi, HlsError, StreamVideoElement } from './types';

const STARTUP_TIMEOUT_MS = 10_000;
const MONITOR_INTERVAL_MS = 3000;
const ERROR_COOLDOWN_MS = 8000;

export async function waitForMediaApi(
  video: StreamVideoElement,
  timeoutMs = 6000,
): Promise<EngineApi> {
  const start = Date.now();
  // The engine appears right after `src` is set. Check then, before its first request can fail.
  if (!video.api) await new Promise((resolve) => setTimeout(resolve));
  while (!video.api) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for player API initialization`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return video.api;
}

function isWatchingDashCatchUp(
  dashPlayer: EngineApi,
  currentTimeSeconds: number,
  liveEdgeToleranceSeconds: number,
): boolean {
  if (!dashPlayer.isDynamic?.()) return false;

  const dvrWindow = dashPlayer.getDvrWindow?.();
  if (!dvrWindow) return false;
  // Only the local buffer can provide footage that has left the DVR window.
  if (dvrWindow.start !== undefined && currentTimeSeconds < dvrWindow.start) return true;

  // Normal live playback already trails the manifest edge by dash.js's target delay.
  const reportedDelaySeconds = dashPlayer.getTargetLiveDelay?.() ?? 0;
  const targetDelaySeconds =
    Number.isFinite(reportedDelaySeconds) && reportedDelaySeconds > 0 ? reportedDelaySeconds : 0;
  const secondsBehindLiveEdge = dvrWindow.end - currentTimeSeconds;
  return secondsBehindLiveEdge > targetDelaySeconds + liveEdgeToleranceSeconds;
}

/** dash-video-element requests an immediate buffer replacement on every manual quality change. */
export function preserveDashBufferOnQualityChange(
  video: StreamVideoElement,
  liveEdgeToleranceSeconds: number,
): void {
  const dashPlayer = video.api;
  const originalSelectRepresentation = dashPlayer?.setRepresentationForTypeById;
  if (!dashPlayer || !originalSelectRepresentation) return;

  dashPlayer.setRepresentationForTypeById = (mediaType, representationId, forceReplaceBuffer) => {
    const preserveBufferedVideo =
      forceReplaceBuffer &&
      mediaType === 'video' &&
      isWatchingDashCatchUp(dashPlayer, video.currentTime, liveEdgeToleranceSeconds);
    return originalSelectRepresentation.call(
      dashPlayer,
      mediaType,
      representationId,
      preserveBufferedVideo ? false : forceReplaceBuffer,
    );
  };
}

export function trackPlaybackResumePosition(video: HTMLVideoElement): void {
  video.addEventListener('pause', () => {
    state.resumePositionSeconds = video.currentTime;
  });
  video.addEventListener('seeked', () => {
    if (video.paused) state.resumePositionSeconds = video.currentTime;
  });
  video.addEventListener('play', () => {
    // Native playback already preserves VOD seeks and restarts ended media.
    if (!isLive() || state.resumePositionSeconds === undefined) return;
    const playableRanges = getMergedLivePlaybackRanges(video);
    const resumeTimeSeconds = resolveLiveResumePosition(
      playableRanges,
      state.resumePositionSeconds,
    );
    if (resumeTimeSeconds !== undefined && video.currentTime !== resumeTimeSeconds) {
      video.currentTime = resumeTimeSeconds;
    }
  });
}

export function createStreamElement(streamType: MediaType): StreamVideoElement {
  const tag = isManifestType(streamType) ? `${streamType}-video` : 'video';
  const el = document.createElement(tag);
  el.setAttribute('slot', 'media');
  // Native playback can load cross-origin files without requiring a CORS response.
  if (tag === 'video') el.setAttribute('playsinline', '');
  else el.setAttribute('crossorigin', '');
  el.setAttribute('autoplay', '');
  return el as StreamVideoElement;
}

/** Must run before `src` is set so early load errors are captured. */
export function setupPlaybackErrorHandlers(
  video: StreamVideoElement,
  streamType: MediaType,
  sourceUrl: string,
): void {
  const label = streamType.toUpperCase();
  if (!isManifestType(streamType)) {
    video.addEventListener('error', () => {
      if (video.error?.code === MediaError.MEDIA_ERR_ABORTED) return;
      showPlaybackErrorUI(`${label} Playback Error`, getMediaErrorMessage(video.error));
    });
    return;
  }
  const sourceHost = safeUrlParse(sourceUrl)?.host ?? '';
  const status = createConnectionStatus(video);
  const errors = createPlaybackErrorTracker((title, message) => {
    status.clear();
    showPlaybackErrorUI(title, message);
  });
  const showError = (error: unknown) => {
    let message: string;
    if (error instanceof MediaError) message = getMediaErrorMessage(error);
    else if (streamType === 'hls') message = getHlsErrorMessage(error, sourceUrl);
    else message = normalizeErrorMessage(error);
    errors.show(`${label} Playback Error`, message);
  };
  const recovery =
    streamType === 'hls'
      ? createHlsErrorHandler(video, sourceUrl, showError, status.showReconnecting)
      : undefined;
  const handleError = recovery?.handleError ?? showError;
  const startedAt = Date.now();
  const boundNativeVideos = new WeakSet<HTMLVideoElement>();
  let started = false;
  let bindRetry: ReturnType<typeof setInterval> | undefined;

  // Only invoked from async callbacks, after startupTimeout/monitor are initialised below.
  const stopWatchers = () => {
    clearTimeout(startupTimeout);
    clearInterval(bindRetry);
    clearInterval(monitor);
  };

  // Engines retry failed requests, so these only explain a startup failure; they are never shown directly.
  const toFailure = buildNetworkFailureMessage(label, sourceHost);
  const unsubscribe = subscribeToNetworkErrors((event) => {
    if (started) return;
    const failure = toFailure(event);
    if (failure) errors.record(failure.title, failure.message);
  });

  const showMediaError = (mediaError: MediaError | null | undefined) => {
    if (mediaError?.code === MediaError.MEDIA_ERR_ABORTED) return;
    if (!mediaError) return showError(getMediaErrorMessage(mediaError));
    handleError(mediaError);
  };

  const onStarted = () => {
    started = true;
    stopWatchers();
    clearPlaybackErrorUI();
  };
  video.addEventListener('loadedmetadata', onStarted);
  video.addEventListener('playing', onStarted);

  const bindNativeVideo = (): boolean => {
    const nativeVideo = video.nativeEl ?? video.shadowRoot?.querySelector('video');
    if (!nativeVideo) return false;
    if (boundNativeVideos.has(nativeVideo)) return true;
    boundNativeVideos.add(nativeVideo);

    nativeVideo.addEventListener('error', () => showMediaError(nativeVideo.error ?? video.error));
    return true;
  };

  if (!bindNativeVideo()) {
    let retries = 0;
    bindRetry = setInterval(() => {
      retries += 1;
      if (bindNativeVideo() || retries >= 40) clearInterval(bindRetry);
    }, 100);
  }

  const startupTimeout = setTimeout(() => {
    if (isPlaybackErrorUIVisible() || recovery?.isRecovering()) return;
    const concrete = errors.getConcreteError();
    if (concrete) return errors.show(concrete.title, concrete.message);
    errors.show(
      `${label} Playback Error`,
      'The stream did not start in time. The manifest or segment requests may be blocked, the ' +
        'link may have expired, or the site may require its own Referer or cookies; add them ' +
        'under "Site headers" and reload.',
      false,
    );
  }, STARTUP_TIMEOUT_MS);

  const monitor = setInterval(() => {
    if (started) return stopWatchers();
    if (!video.isConnected) {
      unsubscribe();
      return stopWatchers();
    }
    if (Date.now() - startedAt < STARTUP_TIMEOUT_MS || recovery?.isRecovering()) return;
    if (isPlaybackErrorUIVisible() || Date.now() - errors.getLastShownAt() <= ERROR_COOLDOWN_MS) {
      return;
    }

    const concrete = errors.getConcreteError();
    if (concrete?.message) {
      errors.show(concrete.title, concrete.message);
    } else {
      errors.show(
        `${label} Playback Error`,
        'Playback is still failing to start. Check the stream URL, its token, network access, ' +
          'and any Referer or cookie the site needs ("Site headers").',
        false,
      );
    }
  }, MONITOR_INTERVAL_MS);

  const handleEngineError = (payload: unknown) => {
    if (!isRecoverableEngineError(payload)) return handleError(payload);

    const error = ((payload as { data?: HlsError }).data ?? payload) as HlsError;
    if (error.type === 'networkError' && !recovery?.isRecovering()) status.showRequestRetry(error);
  };
  const onElementError = (event: Event) =>
    handleEngineError((event as CustomEvent).detail ?? event);
  video.addEventListener('error', () => showMediaError(video.error));
  video.addEventListener('hlsError', onElementError);
  video.addEventListener('dashError', onElementError);

  waitForMediaApi(video)
    .then((api) => {
      bindNativeVideo();
      const onEngineError = (...args: unknown[]) => {
        const payload = args.length > 1 ? args[1] : args[0];
        handleEngineError(payload);
      };
      api.on?.('error', onEngineError);
      if (streamType === 'hls') {
        api.on?.('hlsError', onEngineError);
        // Without a stall there is no `playing` event to clear a message from an earlier failure.
        api.on?.('hlsFragLoaded', status.clear);
      }
    })
    .catch(() => {
      // The engine API may never appear in some failure modes; the media error handler still applies.
    });
}
