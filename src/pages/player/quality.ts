import type { PlayerSettings } from '../../lib/settings';
import type { VideoRenditions, EngineApi, StreamVideoElement } from './types';

type QualityPreference = PlayerSettings['preferredQuality'];

function preferredIndex(
  renditions: VideoRenditions,
  preference: QualityPreference,
  levels: EngineApi['levels'],
) {
  const variants = Array.from(renditions, ({ height, bitrate }, index) => ({
    index,
    videoRange: levels?.[index]?.videoRange,
    height: height || 0,
    bitrate: bitrate || 0,
  }));

  // Rank by resolution, then by bitrate for streams with several encodes at one height.
  // Some manifests only advertise bitrate.
  const hasResolution = variants.some(({ height }) => height > 0);
  const ranked = variants.filter(({ height, bitrate }) =>
    hasResolution ? height > 0 : bitrate > 0,
  );
  ranked.sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);

  if (preference === 'highest') return ranked[0]?.index;
  if (preference === 'lowest') return ranked.at(-1)?.index;
  // A resolution preference should not force HDR when a compatible SDR encode exists.
  const matches = ranked.filter(({ height }) => `${height}p` === preference);
  const sdr = matches.find(({ videoRange }) => videoRange === 'SDR');
  return (sdr ?? matches[0])?.index;
}

export function applyPreferredQuality(
  video: Pick<StreamVideoElement, 'videoRenditions' | 'api'>,
  preference: QualityPreference,
): void {
  const { videoRenditions: renditions } = video;
  if (!renditions || preference === 'auto') return;

  const select = () => {
    if (renditions.selectedIndex >= 0 || renditions.length < 2) return;
    const index = preferredIndex(renditions, preference, video.api?.levels);
    // An unavailable resolution leaves the engine in Auto.
    if (index !== undefined) renditions.selectedIndex = index;
  };

  // Both engines populate the full list before emitting the first event.
  // Apply just once so later manual selections survive.
  if (renditions.length) select();
  else renditions.addEventListener?.('addrendition', select, { once: true });
}
