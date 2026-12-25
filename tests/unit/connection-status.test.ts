import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createConnectionStatus } from '../../src/pages/player/connection-status';
import type { StreamVideoElement } from '../../src/pages/player/types';

const HAVE_NOTHING = 0;
const HAVE_FUTURE_DATA = 3;

const element = { textContent: '', hidden: true };

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(element, { textContent: '', hidden: true });
  vi.stubGlobal('document', { getElementById: () => element });
  vi.stubGlobal('HTMLMediaElement', { HAVE_FUTURE_DATA });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  const video = Object.assign(new EventTarget(), { readyState: HAVE_NOTHING });
  const status = createConnectionStatus(video as unknown as StreamVideoElement);
  return { video, status };
}

it('shows a loading message only for slow streams', () => {
  setup();
  vi.advanceTimersByTime(499);
  expect(element.hidden).toBe(true);
  vi.advanceTimersByTime(1);
  expect(element).toEqual({ textContent: 'Loading stream…', hidden: false });
});

it('never shows a message if the stream starts quickly', () => {
  const { video } = setup();
  video.dispatchEvent(new Event('canplay'));
  vi.runAllTimers();
  expect(element.hidden).toBe(true);
});

it('updates a visible message immediately', () => {
  const { status } = setup();
  vi.runAllTimers();
  status.showReconnecting(2, 5);
  expect(element.textContent).toBe('Reconnecting… (2 of 5)');
  status.showReconnecting(1, 1);
  expect(element.textContent).toBe('Reconnecting…');
  status.showRequestRetry({ response: { code: 403 } });
  expect(element.textContent).toContain('HTTP 403');
  status.showRequestRetry({});
  expect(element.textContent).toBe('Connection problem. Retrying…');
});

it('waits for buffered video to run out before reporting a problem', () => {
  const { video, status } = setup();
  video.readyState = HAVE_FUTURE_DATA;
  status.showRequestRetry({});
  vi.runAllTimers();
  expect(element.hidden).toBe(true);

  video.readyState = HAVE_NOTHING;
  video.dispatchEvent(new Event('waiting'));
  vi.runAllTimers();
  expect(element.hidden).toBe(false);

  video.dispatchEvent(new Event('playing'));
  expect(element).toEqual({ textContent: '', hidden: true });
});
