import type { MediaType } from '../../lib/stream';
import { formatProgress } from '../../lib/time';
import type { EngineApi, StreamVideoElement } from './types';

function bufferAhead({ buffered, currentTime }: HTMLVideoElement): number {
  // A seek can leave several ranges. Only the current one can play without a gap.
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime && currentTime < buffered.end(i)) {
      return buffered.end(i) - currentTime;
    }
  }
  return 0;
}

function formatBitrate(bitsPerSecond?: number): string | undefined {
  if (!bitsPerSecond || bitsPerSecond < 0 || !Number.isFinite(bitsPerSecond)) return;
  if (bitsPerSecond >= 1_000_000_000) return `${(bitsPerSecond / 1_000_000_000).toFixed(2)} Gbps`;
  return bitsPerSecond >= 1_000_000
    ? `${(bitsPerSecond / 1_000_000).toFixed(2)} Mbps`
    : `${Math.round(bitsPerSecond / 1000)} kbps`;
}

function readStreamMetrics(api: EngineApi | undefined, type: MediaType, live: boolean) {
  if (!api) return {};
  if (type === 'hls') {
    const level = api.levels?.[api.currentLevel ?? -1];
    return {
      videoCodec: level?.videoCodec,
      audioCodec: level?.audioCodec,
      frameRate: level?.frameRate,
      bitrate: level?.bitrate,
      bandwidth: api.bandwidthEstimate,
      latency: live ? api.latency : undefined,
    };
  }
  if (type === 'dash') {
    try {
      const video = api.getCurrentRepresentationForType?.('video');
      return {
        videoCodec: video?.codecs,
        audioCodec: api.getCurrentRepresentationForType?.('audio')?.codecs,
        frameRate: video?.frameRate,
        bitrate: video?.bandwidth,
        // dash.js reports throughput in kbit/s, hls.js reports bits/s.
        bandwidth: (api.getAverageThroughput?.('video') ?? 0) * 1000,
        latency: live ? api.getCurrentLiveLatency?.() : undefined,
      };
    } catch {
      // dash.js throws while the stream is initializing or being reset.
      return {};
    }
  }
  return {};
}

function playbackState(media: HTMLVideoElement): string {
  if (media.error) return 'Error';
  if (media.ended) return 'Ended';
  if (media.seeking) return 'Seeking';
  if (!media.readyState) return 'Loading';
  if (media.paused) return 'Paused';
  return media.readyState < media.HAVE_FUTURE_DATA ? 'Buffering' : 'Playing';
}

// Use the same choices as the Quality menu. Buffered video can still be at a different resolution.
function qualitySelection({ videoRenditions }: StreamVideoElement): string | undefined {
  if (!videoRenditions || videoRenditions.length < 2) return;
  const highest = Math.max(...Array.from(videoRenditions, (item) => item.height ?? 0));
  const selected = videoRenditions[videoRenditions.selectedIndex]?.height;
  if (highest > 0) return `${selected ? selected + 'p' : 'Auto'} · max ${highest}p`;
}

function droppedFrames(frames?: VideoPlaybackQuality): string | undefined {
  if (!frames?.totalVideoFrames) return;
  const { droppedVideoFrames, totalVideoFrames } = frames;
  const percent = (100 * droppedVideoFrames) / totalVideoFrames;
  return `${droppedVideoFrames} of ${totalVideoFrames} (${percent.toFixed(2)}%)`;
}

export interface Stat {
  label: string;
  value?: string;
  sample?: number;
}

export function playbackStats(video: StreamVideoElement, type: MediaType, live: boolean): Stat[] {
  const media = video.nativeEl ?? video;
  const stream = readStreamMetrics(video.api, type, live);
  const fps = stream.frameRate;
  const frameRate =
    fps && fps > 0 && Number.isFinite(fps) ? ` · ${Number(fps.toFixed(2))} fps` : '';
  const mode = live ? 'Live' : media.readyState ? 'On demand' : undefined;
  const playback = [type.toUpperCase(), mode, playbackState(media), `${media.playbackRate}×`];
  const buffer = bufferAhead(media);
  const latency = stream.latency;

  return [
    { label: 'Playback', value: playback.filter(Boolean).join(' · ') },
    { label: 'Quality', value: qualitySelection(video) },
    {
      label: 'Resolution',
      value: media.videoWidth
        ? `${media.videoWidth} × ${media.videoHeight}${frameRate}`
        : undefined,
    },
    { label: 'Viewport', value: `${video.clientWidth} × ${video.clientHeight}` },
    { label: 'Dropped frames', value: droppedFrames(media.getVideoPlaybackQuality?.()) },
    { label: 'Codecs', value: [stream.videoCodec, stream.audioCodec].filter(Boolean).join(' / ') },
    {
      label: type === 'dash' ? 'Video bitrate' : 'Variant bitrate',
      value: formatBitrate(stream.bitrate),
    },
    { label: 'Est. bandwidth', value: formatBitrate(stream.bandwidth), sample: stream.bandwidth },
    { label: 'Buffer ahead', value: `${buffer.toFixed(1)} s`, sample: buffer },
    {
      label: 'Position',
      value:
        !live && media.duration > 0 && Number.isFinite(media.duration)
          ? formatProgress(media.currentTime, media.duration)
          : undefined,
    },
    {
      label: 'Live latency',
      value:
        latency != null && Number.isFinite(latency) && latency >= 0
          ? `${latency.toFixed(1)} s`
          : undefined,
    },
  ];
}

export function statsText(stats: Stat[]): string {
  return stats
    .filter((stat) => stat.value)
    .map(({ label, value }) => `${label}: ${value}`)
    .join('\n');
}
