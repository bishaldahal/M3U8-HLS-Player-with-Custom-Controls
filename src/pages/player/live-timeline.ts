// A live playlist can advance past media that is still in the local buffer.
export function livePlaybackRanges(video: Pick<HTMLMediaElement, 'buffered' | 'seekable'>) {
  const ranges: { start: number; end: number }[] = [];
  for (const source of [video.buffered, video.seekable]) {
    for (let i = 0; i < source.length; i++) {
      ranges.push({ start: source.start(i), end: source.end(i) });
    }
  }
  return ranges.sort((a, b) => a.start - b.start);
}

// Keep the requested position if available. Skip a gap to the next playable segment.
export function livePlaybackPosition(
  ranges: ReturnType<typeof livePlaybackRanges>,
  position: number,
): number | undefined {
  for (const range of ranges) {
    if (position <= range.end) return Math.max(position, range.start);
  }
  if (ranges.length) return Math.max(...ranges.map((range) => range.end));
}
