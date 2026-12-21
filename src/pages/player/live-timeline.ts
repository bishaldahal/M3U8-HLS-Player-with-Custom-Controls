interface PlaybackRange {
  start: number;
  end: number;
}

// A live playlist can advance past media that is still in the local buffer.
export function livePlaybackRanges(video: Pick<HTMLMediaElement, 'buffered' | 'seekable'>) {
  const ranges: PlaybackRange[] = [];
  for (const source of [video.buffered, video.seekable]) {
    for (let i = 0; i < source.length; i++) {
      const start = source.start(i);
      const end = source.end(i);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        ranges.push({ start, end });
      }
    }
  }

  const merged: PlaybackRange[] = [];
  for (const range of ranges.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push(range);
  }
  return merged;
}

// An exact range end belongs to the next playable segment when there is a gap.
export function livePlaybackPosition(
  ranges: PlaybackRange[],
  position: number,
): number | undefined {
  for (const range of ranges) {
    if (position < range.end) return Math.max(position, range.start);
  }
  return ranges.at(-1)?.end;
}

// Count only playable seconds, so gaps don't consume multiple number keys.
export function liveFractionPosition(
  ranges: PlaybackRange[],
  fraction: number,
): number | undefined {
  const duration = ranges.reduce((total, range) => total + (range.end - range.start), 0);
  let remaining = duration * fraction;
  for (const { start, end } of ranges) {
    if (remaining < end - start) return start + remaining;
    remaining -= end - start;
  }
  return ranges.at(-1)?.end;
}
