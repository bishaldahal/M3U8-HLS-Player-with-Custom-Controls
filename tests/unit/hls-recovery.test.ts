import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { createHlsErrorHandler } from '../../src/pages/player/hls-recovery';
import type { StreamVideoElement } from '../../src/pages/player/types';

const networkError = { type: 'networkError' };
const decodeError = { type: 'mediaError' };

afterEach(() => vi.useRealTimers());

function setup() {
  vi.useFakeTimers();
  const policy = { default: { maxLoadTimeMs: 20000, errorRetry: { maxNumRetry: 6 } } };
  const api = Object.assign(new EventEmitter(), {
    config: { fragLoadPolicy: policy, manifestLoadPolicy: policy, playlistLoadPolicy: policy },
    levels: [{}],
    loadingEnabled: true,
    loadSource: vi.fn(),
    startLoad: vi.fn(),
    recoverMediaError: vi.fn(),
  });
  const video = Object.assign(new EventTarget(), {
    api,
    isConnected: true,
    currentTime: 36,
    duration: 120,
  });
  const showError = vi.fn();
  const onReconnect = vi.fn();
  const { handleError, isRecovering } = createHlsErrorHandler(
    video as unknown as StreamVideoElement,
    'playlist.m3u8',
    showError,
    onReconnect,
  );

  function playTo(seconds: number) {
    video.currentTime = seconds;
    video.dispatchEvent(new Event('timeupdate'));
  }

  return { video, api, handleError, isRecovering, showError, onReconnect, policy, playTo };
}

it('resumes the existing loader once for duplicate errors and reports a failed retry', () => {
  const { api, handleError, showError, policy } = setup();
  handleError(networkError);
  handleError(networkError);
  vi.advanceTimersByTime(1000);
  expect(api.loadSource).not.toHaveBeenCalled();
  expect(api.startLoad).toHaveBeenCalledExactlyOnceWith();
  expect(api.config.fragLoadPolicy.default).toEqual({
    maxLoadTimeMs: 20000,
    errorRetry: null,
    timeoutRetry: null,
  });
  expect(api.config.manifestLoadPolicy).toBe(policy);
  expect(showError).not.toHaveBeenCalled();

  handleError(networkError);
  expect(showError).toHaveBeenCalledExactlyOnceWith(networkError);
  expect(api.config.fragLoadPolicy).toBe(policy);
  expect(api.listenerCount('hlsFragLoaded')).toBe(0);
});

it('restores the original policy if the loader throws during recovery', () => {
  const { api, handleError, showError, policy } = setup();
  api.startLoad.mockImplementationOnce(() => {
    throw new Error('Loader unavailable');
  });

  handleError(networkError);
  vi.runAllTimers();
  expect(api.config.fragLoadPolicy).toBe(policy);
  expect(api.listenerCount('hlsFragLoaded')).toBe(0);
  expect(showError).toHaveBeenCalledExactlyOnceWith(networkError);
});

it('requests the source again if the initial manifest failed to load', () => {
  const { api, handleError, policy } = setup();
  api.levels = [];
  handleError(networkError);
  vi.runAllTimers();
  expect(api.loadSource).toHaveBeenCalledExactlyOnceWith('playlist.m3u8');
  expect(api.startLoad).toHaveBeenCalledExactlyOnceWith();
  expect(api.config.manifestLoadPolicy.default.errorRetry).toBeNull();
  api.emit('hlsManifestLoaded');
  expect(api.config.manifestLoadPolicy).toBe(policy);
});

it.each([
  ['levelLoadError', 'hlsLevelLoaded'],
  ['audioTrackLoadError', 'hlsAudioTrackLoaded'],
  ['subtitleTrackLoadError', 'hlsSubtitleTrackLoaded'],
])('restores the playlist policy for %s on %s', (details, loadedEvent) => {
  const { api, handleError, policy } = setup();
  handleError({ ...networkError, details });
  vi.runAllTimers();
  expect(api.config.playlistLoadPolicy.default.errorRetry).toBeNull();
  expect(api.config.fragLoadPolicy).toBe(policy);

  api.emit(loadedEvent);
  expect(api.config.playlistLoadPolicy).toBe(policy);
});

it('allows recovery again after playback advances past the failed segment', () => {
  const { video, api, handleError, playTo } = setup();
  handleError({ ...networkError, frag: { start: 40 } });
  vi.runAllTimers();
  api.emit('hlsFragLoaded');
  video.dispatchEvent(new Event('playing'));
  playTo(42);

  handleError(decodeError);
  vi.runAllTimers();
  expect(api.recoverMediaError).toHaveBeenCalledOnce();
  expect(api.startLoad).toHaveBeenCalledOnce();
});

it('does not reset recovery while playing buffered frames before the failure', () => {
  const { video, api, handleError, showError, playTo } = setup();
  const failure = { ...decodeError, frag: { start: 40 } };
  handleError(failure);
  vi.runAllTimers();
  video.dispatchEvent(new Event('playing'));
  playTo(39);
  handleError(failure);
  vi.runAllTimers();
  expect(api.recoverMediaError).toHaveBeenCalledOnce();
  expect(showError).toHaveBeenCalledExactlyOnceWith(failure);
});

it('restarts loading at the interrupted position after a fatal decoder error', () => {
  const { api, handleError } = setup();
  api.loadingEnabled = false;
  handleError(decodeError);
  vi.runAllTimers();
  expect(api.recoverMediaError).toHaveBeenCalledOnce();
  expect(api.startLoad).toHaveBeenCalledExactlyOnceWith(36);
});

it('cancels the retry if playback resumes during the delay', () => {
  const { video, api, handleError } = setup();
  handleError(networkError);
  video.dispatchEvent(new Event('playing'));
  vi.runAllTimers();
  expect(api.loadSource).not.toHaveBeenCalled();
  expect(api.startLoad).not.toHaveBeenCalled();
});

it.each([400, 401, 403, 410, 416])('reports HTTP %i immediately', (code) => {
  const { handleError, showError, api } = setup();
  const error = { ...networkError, response: { code } };
  handleError({ data: error });
  expect(showError).toHaveBeenCalledExactlyOnceWith(error);
  vi.runAllTimers();
  expect(api.startLoad).not.toHaveBeenCalled();
});

it.each([404, 408, 429, 503])('retries a temporary HTTP %i', (code) => {
  const { api, handleError } = setup();
  handleError({ ...networkError, response: { code } });
  vi.runAllTimers();
  expect(api.startLoad).toHaveBeenCalledOnce();
});

it.each([
  { ...decodeError, details: 'fragParsingError' },
  { ...networkError, details: 'manifestParsingError' },
  { ...decodeError, details: 'bufferIncompatibleCodecsError' },
])('reports $details and cancels any pending restart', (error) => {
  const { api, handleError, showError } = setup();
  handleError(networkError);
  handleError(error);
  vi.runAllTimers();
  expect(showError).toHaveBeenCalledExactlyOnceWith(error);
  expect(api.startLoad).not.toHaveBeenCalled();
  expect(api.recoverMediaError).not.toHaveBeenCalled();
});

it.each([
  ['a server error before playback', { ...networkError, response: { code: 503 } }, false],
  ['a dropped connection after playback', networkError, true],
])('reconnects with increasing delays for %s', (_name, error, hasPlayed) => {
  const { video, api, handleError, isRecovering, showError, onReconnect, policy } = setup();
  if (hasPlayed) video.dispatchEvent(new Event('playing'));

  for (const [index, delay] of [1000, 2000, 4000, 8000, 16000].entries()) {
    handleError(error);
    expect(onReconnect).toHaveBeenLastCalledWith(index + 1, 5);
    vi.advanceTimersByTime(delay - 1);
    expect(api.startLoad).toHaveBeenCalledTimes(index);
    vi.advanceTimersByTime(1);
    expect(api.startLoad).toHaveBeenCalledTimes(index + 1);
    expect(isRecovering()).toBe(true);
  }
  expect(showError).not.toHaveBeenCalled();

  handleError(error);
  expect(showError).toHaveBeenCalledExactlyOnceWith(error);
  expect(isRecovering()).toBe(false);
  expect(api.config.fragLoadPolicy).toBe(policy);
  expect(api.listenerCount('hlsFragLoaded')).toBe(0);
});

it('starts a fresh set of attempts after a successful reconnect', () => {
  const { video, api, handleError, isRecovering, onReconnect, playTo } = setup();
  video.dispatchEvent(new Event('playing'));
  handleError(networkError);
  vi.runAllTimers();
  handleError(networkError);
  vi.runAllTimers();
  api.emit('hlsFragLoaded');
  playTo(42);
  expect(isRecovering()).toBe(false);

  handleError(networkError);
  expect(onReconnect).toHaveBeenLastCalledWith(1, 5);
});

it('keeps the retry when buffered video plays while the loader is stopped', () => {
  const { video, api, handleError } = setup();
  api.loadingEnabled = false;
  handleError(networkError);
  video.dispatchEvent(new Event('playing'));
  vi.runAllTimers();
  expect(api.startLoad).toHaveBeenCalledOnce();
});

it('stops reporting a recovery once the retried request succeeds', () => {
  const { api, handleError, isRecovering } = setup();
  api.levels = [];
  handleError({ ...networkError, response: { code: 503 } });
  vi.runAllTimers();
  expect(isRecovering()).toBe(true);
  // Later segment failures must still reach the startup timeout.
  api.emit('hlsManifestLoaded');
  expect(isRecovering()).toBe(false);
});

it.each([
  ['three times after playback', true, 3],
  ['once if the stream never played', false, 1],
])('retries a missing file %s', (_name, hasPlayed, limit) => {
  const { video, api, handleError, showError, onReconnect } = setup();
  const error = { ...networkError, response: { code: 404 } };
  if (hasPlayed) video.dispatchEvent(new Event('playing'));

  for (let attempt = 1; attempt <= limit; attempt += 1) {
    handleError(error);
    expect(onReconnect).toHaveBeenLastCalledWith(attempt, limit);
    vi.runAllTimers();
  }
  expect(showError).not.toHaveBeenCalled();
  handleError(error);
  expect(showError).toHaveBeenCalledExactlyOnceWith(error);
  expect(api.startLoad).toHaveBeenCalledTimes(limit);
});
