interface LivePlaybackRange {
  start: number;
  end: number;
}

// A live playlist can advance past media that is still in the local buffer.
export function getMergedLivePlaybackRanges(
  video: Pick<HTMLMediaElement, 'buffered' | 'seekable'>,
) {
  const availableRanges: LivePlaybackRange[] = [];
  for (const timeRanges of [video.buffered, video.seekable]) {
    for (let rangeIndex = 0; rangeIndex < timeRanges.length; rangeIndex++) {
      const start = timeRanges.start(rangeIndex);
      const end = timeRanges.end(rangeIndex);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        availableRanges.push({ start, end });
      }
    }
  }

  const mergedRanges: LivePlaybackRange[] = [];
  availableRanges.sort((firstRange, secondRange) => firstRange.start - secondRange.start);
  for (const range of availableRanges) {
    const previousRange = mergedRanges.at(-1);
    if (previousRange && range.start <= previousRange.end) {
      previousRange.end = Math.max(previousRange.end, range.end);
    } else {
      mergedRanges.push(range);
    }
  }
  return mergedRanges;
}

// An exact range end belongs to the next playable segment when there is a gap.
export function resolveLiveResumePosition(
  playableRanges: LivePlaybackRange[],
  requestedPositionSeconds: number,
): number | undefined {
  for (const range of playableRanges) {
    if (requestedPositionSeconds < range.end)
      return Math.max(requestedPositionSeconds, range.start);
  }
  return playableRanges.at(-1)?.end;
}

// Count only playable seconds, so gaps don't consume multiple number keys.
export function getLivePositionForPlayableFraction(
  playableRanges: LivePlaybackRange[],
  playbackFraction: number,
): number | undefined {
  const totalPlayableSeconds = playableRanges.reduce(
    (totalSeconds, range) => totalSeconds + (range.end - range.start),
    0,
  );
  let remainingSeconds = totalPlayableSeconds * playbackFraction;
  for (const { start, end } of playableRanges) {
    const rangeDurationSeconds = end - start;
    if (remainingSeconds < rangeDurationSeconds) return start + remainingSeconds;
    remainingSeconds -= rangeDurationSeconds;
  }
  return playableRanges.at(-1)?.end;
}
