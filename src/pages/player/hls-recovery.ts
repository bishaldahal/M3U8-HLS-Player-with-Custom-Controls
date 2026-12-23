import type { EngineApi, HlsLoadPolicyName, StreamVideoElement } from './types';

const RETRY_DELAY_MS = 1000;
const RECOVERY_PROGRESS_SECONDS = 1;
const RETRYABLE_4XX = new Set([404, 408, 429]);
const UNRECOVERABLE_ERRORS = new Set([
  'manifestParsingError',
  'levelParsingError',
  'fragParsingError',
  'fragDecryptError',
  'manifestIncompatibleCodecsError',
  'bufferIncompatibleCodecsError',
]);

interface HlsError {
  type?: string;
  details?: string;
  response?: { code?: number };
  frag?: { start: number };
}

type RecoveryKind = 'network' | 'decode';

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
  if (!status || status >= 500 || RETRYABLE_4XX.has(status)) return 'network';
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

interface RecoveryAttempt {
  resetAt: number;
  restorePolicy?: () => void;
}

// The engine has exhausted its retries. Keep the original timeouts for one extra request.
function prepareNetworkRetry(
  api: EngineApi,
  details: string | undefined,
  attempt: RecoveryAttempt,
) {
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
    attempt.restorePolicy = undefined;
  };
  attempt.restorePolicy = restore;
  api.once(loadedEvent, restore);
}

/** Allow one retry per interruption, shared by native video and hls.js error events. */
export function createHlsErrorHandler(
  video: StreamVideoElement,
  sourceUrl: string,
  showError: (error: unknown) => void,
) {
  let pendingRetry: ReturnType<typeof setTimeout> | undefined;
  let recovery: RecoveryAttempt | undefined;

  function cancelPendingRetry() {
    clearTimeout(pendingRetry);
    pendingRetry = undefined;
  }

  function fail(error: unknown) {
    cancelPendingRetry();
    recovery?.restorePolicy?.();
    showError(error);
  }

  video.addEventListener('playing', cancelPendingRetry);
  video.addEventListener('timeupdate', () => {
    // A decoder restart can briefly play buffered frames before the failed segment.
    if (!recovery || recovery.restorePolicy || video.seeking || video.paused) return;
    if (video.currentTime >= recovery.resetAt) recovery = undefined;
  });

  function retry(kind: RecoveryKind, error: HlsError) {
    pendingRetry = undefined;
    if (!video.isConnected) return;

    const position = video.currentTime;
    const failedAt = Math.max(position, error.frag?.start ?? 0);
    recovery = { resetAt: failedAt + RECOVERY_PROGRESS_SECONDS };

    const api = video.api;
    try {
      if (!api?.startLoad) return reloadNativeHls(video);

      if (kind === 'decode' && api.recoverMediaError) {
        // recoverMediaError restarts loading only if it was already running.
        const wasStopped = api.loadingEnabled === false;
        api.recoverMediaError();
        if (wasStopped) api.startLoad(position);
        return;
      }

      prepareNetworkRetry(api, error.details, recovery);
      if (api.levels?.length === 0) api.loadSource?.(sourceUrl);
      api.startLoad();
    } catch {
      fail(error);
    }
  }

  return function handleError(payload: unknown) {
    if (!payload || typeof payload !== 'object') return fail(payload);
    const error = 'data' in payload ? (payload.data ?? payload) : payload;
    if (recovery || typeof error !== 'object') return fail(error);

    const kind = recoveryKind(error);
    if (!kind) return fail(error);
    if (pendingRetry !== undefined) return;

    pendingRetry = setTimeout(() => retry(kind, error), RETRY_DELAY_MS);
  };
}
