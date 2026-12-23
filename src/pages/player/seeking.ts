import {
  getLivePositionForPlayableFraction,
  getMergedLivePlaybackRanges,
  resolveLiveResumePosition,
} from './live-timeline';
import { isLive, state } from './state';
import type { StreamVideoElement } from './types';

export function seekToPosition(video: HTMLVideoElement, targetTimeSeconds: number): void {
  if (!Number.isFinite(targetTimeSeconds)) return;
  video.currentTime = targetTimeSeconds;
  // Play can fire before seeked, so invalidate the old pause position immediately.
  state.resumePositionSeconds = video.currentTime;
}

export function seekToPlaybackFraction(video: StreamVideoElement, playbackFraction: number): void {
  if (!isLive()) {
    seekToPosition(video, video.duration * playbackFraction);
    return;
  }
  // The first segment of a sliding HLS playlist can expire during the seek.
  // Start at the oldest retained footage so hls.js doesn't jump back to live.
  if (
    playbackFraction === 0 &&
    state.streamType === 'hls' &&
    video.api?.latestLevelDetails?.type !== 'EVENT' &&
    video.buffered.length > 0
  ) {
    seekToPosition(video, video.buffered.start(0));
    return;
  }
  const playableRanges = getMergedLivePlaybackRanges(video);
  const targetTimeSeconds = getLivePositionForPlayableFraction(playableRanges, playbackFraction);
  if (targetTimeSeconds !== undefined) seekToPosition(video, targetTimeSeconds);
}

export function seekBySeconds(video: HTMLVideoElement, offsetSeconds: number): void {
  seekToPosition(video, video.currentTime + offsetSeconds);
}

export function seekToEnd(video: HTMLVideoElement): void {
  if (!isLive()) {
    seekToPosition(video, video.duration);
  } else if (video.buffered.length > 0) {
    seekToPosition(video, video.buffered.end(video.buffered.length - 1));
  }
}

export function parseTimestamp(input: string): number | undefined {
  const value = input.trim();
  if (!/^(?:\d+:[0-5]\d|\d+:[0-5]\d:[0-5]\d)$/.test(value)) return;
  const seconds = value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isSafeInteger(seconds) ? seconds : undefined;
}

export function jumpPosition(video: HTMLVideoElement, seconds: number, live: boolean) {
  if (live) {
    const ranges = getMergedLivePlaybackRanges(video);
    if (!ranges.length) return;
    return resolveLiveResumePosition(ranges, ranges[0].start + seconds);
  }
  if (Number.isFinite(video.duration)) return Math.min(seconds, video.duration);
}
