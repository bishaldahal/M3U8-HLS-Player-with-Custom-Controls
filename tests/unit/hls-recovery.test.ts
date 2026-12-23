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
  const handleError = createHlsErrorHandler(
    video as unknown as StreamVideoElement,
    'playlist.m3u8',
    showError,
  );

  function playTo(seconds: number) {
    video.currentTime = seconds;
    video.dispatchEvent(new Event('timeupdate'));
  }

  return { video, api, handleError, showError, policy, playTo };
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
