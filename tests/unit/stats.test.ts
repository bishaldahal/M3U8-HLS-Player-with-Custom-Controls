import { describe, expect, it } from 'vitest';
import { playbackStats, statsText } from '../../src/pages/player/playback-stats';
import type { EngineApi, StreamVideoElement } from '../../src/pages/player/types';

function sampleVideo(api?: EngineApi) {
  return {
    api,
    readyState: 4,
    HAVE_FUTURE_DATA: 3,
    duration: 90,
    videoWidth: 1920,
    videoHeight: 1080,
    clientWidth: 800,
    clientHeight: 450,
    playbackRate: 1,
    currentTime: 7,
    buffered: {
      length: 2,
      start: (i: number) => [0, 20][i],
      end: (i: number) => [10, 28][i],
    },
  } as StreamVideoElement;
}

function readings(...args: Parameters<typeof playbackStats>) {
  return Object.fromEntries(playbackStats(...args).map(({ label, value }) => [label, value]));
}

describe('Stats for nerds', () => {
  it('keeps the selected quality distinct from the decoded resolution', () => {
    const video = sampleVideo();
    video.videoRenditions = {
      0: { height: 720 },
      1: { height: 1080 },
      length: 2,
      selectedIndex: -1,
    };
    expect(readings(video, 'hls', false).Quality).toBe('Auto · max 1080p');
    video.videoRenditions.selectedIndex = 0;
    expect(readings(video, 'hls', false)).toMatchObject({
      Quality: '720p · max 1080p',
      Resolution: '1920 × 1080',
    });
  });

  it('copies only displayed readings, without the source or unavailable metrics', () => {
    const video = sampleVideo();
    video.src = 'https://example.test/movie.mp4?token=private';
    const report = statsText(playbackStats(video, 'mp4', false));
    expect(report).toContain('Buffer ahead: 3.0 s');
    expect(report).toContain('Position: 0:07 / 1:30');
    expect(report).not.toContain('private');
    expect(report).not.toContain('Codecs');
    expect(report).not.toContain('Est. bandwidth');
  });

  it('reports buffering separately from pausing or seeking', () => {
    const video = sampleVideo();
    Object.assign(video, { readyState: 2 });
    expect(readings(video, 'hls', true).Playback).toContain('Buffering');
    Object.assign(video, { paused: true });
    expect(readings(video, 'hls', true).Playback).toContain('Paused');
    Object.assign(video, { seeking: true });
    expect(readings(video, 'hls', true).Playback).toContain('Seeking');
    expect(readings(video, 'hls', true).Position).toBeUndefined();
  });

  it('counts only contiguous buffered time and skips unavailable file metrics', () => {
    const video = sampleVideo();
    const stats = readings(video, 'mp4', false);
    expect(stats['Buffer ahead']).toBe('3.0 s');
    expect(stats['Est. bandwidth']).toBeUndefined();
    expect(stats['Dropped frames']).toBeUndefined();
    video.currentTime = 10;
    expect(readings(video, 'mp4', false)['Buffer ahead']).toBe('0.0 s');
    video.currentTime = 22;
    expect(readings(video, 'mp4', false)['Buffer ahead']).toBe('6.0 s');
  });

  it('reads native frame counters and the current HLS variant, including live latency', () => {
    const video = sampleVideo({
      levels: [{ bitrate: 500_000 }, { bitrate: 2_300_000, frameRate: 29.97 }],
      currentLevel: 1,
      bandwidthEstimate: 6_000_000,
      latency: 4.25,
    });
    video.nativeEl = sampleVideo();
    video.nativeEl.getVideoPlaybackQuality = () => ({
      creationTime: 0,
      corruptedVideoFrames: 0,
      droppedVideoFrames: 2,
      totalVideoFrames: 420,
    });
    expect(readings(video, 'hls', true)).toMatchObject({
      Playback: 'HLS · Live · Playing · 1×',
      Resolution: '1920 × 1080 · 29.97 fps',
      'Variant bitrate': '2.30 Mbps',
      'Est. bandwidth': '6.00 Mbps',
      'Dropped frames': '2 of 420 (0.48%)',
      'Live latency': '4.3 s',
    });
    expect(readings(video, 'hls', false)['Live latency']).toBeUndefined();
  });

  it('distinguishes DASH representation bitrate in bits/s from throughput in kbit/s', () => {
    const video = sampleVideo({
      getCurrentRepresentationForType: (type) =>
        type === 'video'
          ? { codecs: 'avc1.42c01e', bandwidth: 900_000 }
          : { codecs: 'mp4a.40.2', bandwidth: 128_000 },
      getAverageThroughput: () => 6250,
      getCurrentLiveLatency: () => NaN,
    });
    const stats = readings(video, 'dash', true);
    expect(stats).toMatchObject({
      Codecs: 'avc1.42c01e / mp4a.40.2',
      'Video bitrate': '900 kbps',
      'Est. bandwidth': '6.25 Mbps',
    });
    expect(stats['Live latency']).toBeUndefined();
  });

  it('keeps browser metrics available during a DASH reset', () => {
    const video = sampleVideo({
      getCurrentRepresentationForType() {
        throw new Error('Streaming not initialized');
      },
    });
    const stats = readings(video, 'dash', false);
    expect(stats.Codecs).toBeFalsy();
    expect(stats.Viewport).toBe('800 × 450');
  });
});
