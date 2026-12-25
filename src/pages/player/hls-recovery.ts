import type { EngineApi, HlsError, HlsLoadPolicyName, StreamVideoElement } from './types';

/** Waits before each reconnect, about 30 seconds in total. */
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];
/** A missing file may come back within seconds, but it can also mean a live stream has ended. */
const NOT_FOUND_ATTEMPTS = 3;
const RECOVERY_PROGRESS_SECONDS = 1;
const UNRECOVERABLE_ERRORS = new Set([
  'manifestParsingError',
  'levelParsingError',
  'fragParsingError',
  'fragDecryptError',
  'manifestIncompatibleCodecsError',
  'bufferIncompatibleCodecsError',
]);

type RecoveryKind = 'network' | 'decode';

const isServerBusy = (status: number) => status === 408 || status === 429 || status >= 500;

function recoveryKind(error: HlsError | MediaError): RecoveryKind | undefined {
  if ('code' in error) {
    if (error.code === MediaError.MEDIA_ERR_NETWORK) return 'network';
    if (error.code === MediaError.MEDIA_ERR_DECODE) return 'decode';
    return;
  }

  if (error.details && UNRECOVERABLE_ERRORS.has(error.details)) return;
  if (error.type === 'mediaError') return 'decode';
  if (error.type !== 'networkError') return;

  const status = error.response?.code;
  if (!status || status === 404 || isServerBusy(status)) return 'network';
}

/** A stream that has never played is more likely to have a bad link than a brief outage. */
function maxAttempts(kind: RecoveryKind, error: HlsError, hasPlayed: boolean): number {
  if (kind === 'decode') return 1;
  const status = error.response?.code ?? 0;
  if (isServerBusy(status)) return RETRY_DELAYS_MS.length;
  if (!hasPlayed) return 1;
  return status === 404 ? NOT_FOUND_ATTEMPTS : RETRY_DELAYS_MS.length;
}

function reloadNativeHls(video: StreamVideoElement) {
  if (!video.nativeEl) throw new Error('HLS player is unavailable');
  const position = video.currentTime;
  if (Number.isFinite(video.duration) && position > 0) {
    const restorePosition = () => {
      video.currentTime = position;
    };
    video.addEventListener('loadedmetadata', restorePosition, { once: true });
  }
  video.nativeEl.load();
}

function loadTarget(
  api: EngineApi,
  details = '',
): [policy: HlsLoadPolicyName, loadedEvent: string] {
  if (api.levels?.length === 0) return ['manifestLoadPolicy', 'hlsManifestLoaded'];
  if (details.startsWith('level')) return ['playlistLoadPolicy', 'hlsLevelLoaded'];
  if (details.startsWith('audioTrack')) return ['playlistLoadPolicy', 'hlsAudioTrackLoaded'];
  if (details.startsWith('subtitleTrack')) return ['playlistLoadPolicy', 'hlsSubtitleTrackLoaded'];
  return ['fragLoadPolicy', 'hlsFragLoaded'];
}

interface Recovery {
  attempts: number;
  /** Playback past this time means the interruption is over. */
  resetAt: number;
  failed?: boolean;
  /** Set until the retried request succeeds. */
  restorePolicy?: () => void;
}

// The engine has exhausted its retries. Keep the original timeouts for one extra request.
function prepareNetworkRetry(api: EngineApi, details: string | undefined, recovery: Recovery) {
  const [policy, loadedEvent] = loadTarget(api, details);
  const config = api.config;
  const original = config?.[policy];
  if (!config || !original || !api.once) return;

  config[policy] = {
    default: { ...original.default, errorRetry: null, timeoutRetry: null },
  };

  const restore = () => {
    config[policy] = original;
    api.off?.(loadedEvent, restore);
    recovery.restorePolicy = undefined;
  };
  recovery.restorePolicy = restore;
  api.once(loadedEvent, restore);
}

/** Reconnect after an interruption, shared by native video and hls.js error events. */
export function createHlsErrorHandler(
  video: StreamVideoElement,
  sourceUrl: string,
  showError: (error: unknown) => void,
  onReconnect: (attempt: number, limit: number) => void = () => {},
) {
  let pendingRetry: ReturnType<typeof setTimeout> | undefined;
  let recovery: Recovery | undefined;
  let hasPlayed = false;

  function cancelPendingRetry() {
    clearTimeout(pendingRetry);
    pendingRetry = undefined;
  }

  function fail(error: unknown) {
    cancelPendingRetry();
    recovery?.restorePolicy?.();
    if (recovery) recovery.failed = true;
    showError(error);
  }

  video.addEventListener('playing', () => {
    hasPlayed = true;
    // Buffered video can play while the loader is stopped; it still needs the retry.
    if (video.api?.loadingEnabled !== false) cancelPendingRetry();
  });
  video.addEventListener('timeupdate', () => {
    const isWaitingForRetry = pendingRetry !== undefined || recovery?.restorePolicy;
    if (!recovery || isWaitingForRetry || video.seeking || video.paused) return;
    // A decoder restart can briefly play buffered frames before the failed segment.
    if (video.currentTime >= recovery.resetAt) recovery = undefined;
  });

  function restartPlayback(kind: RecoveryKind, error: HlsError, attempt: Recovery) {
    const api = video.api;
    if (!api?.startLoad) return reloadNativeHls(video);

    if (kind === 'decode' && api.recoverMediaError) {
      // recoverMediaError restarts loading only if it was already running.
      const position = video.currentTime;
      const wasStopped = api.loadingEnabled === false;
      api.recoverMediaError();
      if (wasStopped) api.startLoad(position);
      return;
    }

    prepareNetworkRetry(api, error.details, attempt);
    if (api.levels?.length === 0) api.loadSource?.(sourceUrl);
    api.startLoad();
  }

  function retry(kind: RecoveryKind, error: HlsError) {
    pendingRetry = undefined;
    if (!video.isConnected) return;

    const failedAt = Math.max(video.currentTime, error.frag?.start ?? 0);
    // The previous attempt's policy must go first, or it would be saved as the original.
    recovery?.restorePolicy?.();
    recovery = {
      attempts: (recovery?.attempts ?? 0) + 1,
      resetAt: failedAt + RECOVERY_PROGRESS_SECONDS,
    };
    try {
      restartPlayback(kind, error, recovery);
    } catch {
      fail(error);
    }
  }

  function handleError(payload: unknown) {
    if (!payload || typeof payload !== 'object') return fail(payload);
    const error = 'data' in payload ? (payload.data ?? payload) : payload;
    if (typeof error !== 'object') return fail(error);

    const kind = recoveryKind(error);
    if (!kind) return fail(error);
    if (pendingRetry !== undefined) return;

    const attempts = recovery?.attempts ?? 0;
    const limit = maxAttempts(kind, error, hasPlayed);
    if (recovery?.failed || attempts >= limit) return fail(error);

    pendingRetry = setTimeout(() => retry(kind, error), RETRY_DELAYS_MS[attempts]);
    onReconnect(attempts + 1, limit);
  }

  return {
    handleError,
    /** Whether a retry is scheduled or its request is still unanswered. */
    isRecovering: () => pendingRetry !== undefined || recovery?.restorePolicy !== undefined,
  };
}
