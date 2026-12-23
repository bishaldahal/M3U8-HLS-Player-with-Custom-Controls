import type { StreamVideoElement } from './types';

// A seek or dropped presentation breaks adjacency. Keep recent consecutive timestamps
// so stepping back through variable-rate footage uses the frames actually displayed.
export class FrameHistory {
  private times: number[] = [];
  private lastFrame = 0;
  private interval = 0;

  observe(time: number, frame: number, interrupted = false) {
    const previous = this.times.at(-1);
    const delta = previous === undefined ? 0 : time - previous;
    if (!interrupted && delta > 0 && delta < 1 && frame === this.lastFrame + 1) {
      this.interval = delta;
    } else {
      this.times = [];
    }
    this.lastFrame = frame;
    this.times.push(time);
    if (this.times.length > 240) this.times.shift();
  }

  target(time: number, count: number, fps: number, reportedRate?: number) {
    if (fps > 0) return time + count / fps;
    const interval = this.interval || 1 / (reportedRate && reportedRate > 0 ? reportedRate : 30);
    // Playback can lead the last presentation callback by a frame. Anchor to
    // that timestamp so the first step and subsequent paused steps stay aligned.
    const last = this.times.at(-1);
    if (last === undefined || time < this.times[0] || time >= last + 2 * interval) {
      return time + count * interval;
    }

    let index = this.times.length - 1;
    while (index > 0 && this.times[index] > time) index--;
    if (time >= last + interval) index++;

    const target = index + count;
    const anchor = Math.max(0, Math.min(target, this.times.length - 1));
    // Seek just inside the destination frame to avoid rounding to the previous one.
    return this.times[anchor] + (target - anchor) * interval + 0.0001;
  }
}

export function trackFrames(video: StreamVideoElement) {
  const media = video.nativeEl ?? video;
  const history = new FrameHistory();
  let interrupted = false;
  media.addEventListener('seeking', () => {
    interrupted = true;
  });
  const record: VideoFrameRequestCallback = (_, metadata) => {
    if (!media.paused && !media.seeking) {
      history.observe(metadata.mediaTime, metadata.presentedFrames, interrupted);
      interrupted = false;
    }
    media.requestVideoFrameCallback(record);
  };
  media.requestVideoFrameCallback?.(record);
  return (count: number, fps: number) => {
    video.pause();
    const api = video.api;
    let rate = api?.levels?.[api.currentLevel ?? -1]?.frameRate;
    try {
      rate ??= api?.getCurrentRepresentationForType?.('video')?.frameRate;
    } catch {
      // DASH can be between representations during a switch.
    }
    return history.target(video.currentTime, count, fps, rate);
  };
}
