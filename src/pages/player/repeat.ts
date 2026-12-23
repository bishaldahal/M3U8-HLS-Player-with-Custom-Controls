import type { Notify } from './types';
import { formatFrameTime } from '../../lib/time';
import { getMergedLivePlaybackRanges } from './live-timeline';
import { seekToPosition } from './seeking';
import { isLive } from './state';

type Loop = { start: number; end?: number };

function startExpired(video: HTMLVideoElement, start: number) {
  const ranges = getMergedLivePlaybackRanges(video);
  // During a stream switch there may temporarily be no ranges at all.
  return ranges.length > 0 && !ranges.some((range) => start >= range.start && start < range.end);
}

function renderMarkers(range: HTMLElement, duration: number, loop?: Loop) {
  const [min, max] = range.getAttribute('mediaseekable')?.split(':').map(Number) ?? [0, duration];
  function place(name: 'a' | 'b', time?: number) {
    range.toggleAttribute('data-' + name, time !== undefined);
    if (time === undefined || !(max > min)) return;
    const fraction = Math.max(0, Math.min(1, (time - min) / (max - min)));
    range.style.setProperty('--loop-' + name, fraction * 100 + '%');
  }
  place('a', loop?.start);
  place('b', loop?.end);
}

export function setupRepeat(video: HTMLVideoElement, notify: Notify) {
  const range = document.querySelector<HTMLElement>('media-time-range')!;
  const start = document.querySelector<HTMLButtonElement>('#mark-a')!;
  const end = document.querySelector<HTMLButtonElement>('#mark-b')!;
  const clear = document.querySelector<HTMLButtonElement>('#clear-loop')!;
  const repeat = document.querySelector<HTMLInputElement>('#repeat-video')!;
  const status = document.querySelector<HTMLElement>('#loop-status')!;
  let loop: Loop | undefined;
  let timer: number | undefined;

  function render() {
    start.toggleAttribute('data-set', !!loop);
    end.toggleAttribute('data-set', loop?.end !== undefined);
    status.textContent = repeat.checked ? 'Repeating the whole video' : '';
    if (loop) {
      const a = formatFrameTime(loop.start);
      status.textContent =
        loop.end === undefined
          ? `A at ${a}. Play or seek ahead, then set B.`
          : `Loop ${a} – ${formatFrameTime(loop.end)}`;
    }
    clear.disabled = end.disabled = !loop;
    renderMarkers(range, video.duration, loop);
  }

  function setLoop(next?: Loop) {
    window.clearInterval(timer);
    loop = next;
    if (loop) {
      video.loop = repeat.checked = false;
      // A pending live start only needs expiry checks. A complete loop needs
      // tighter timing than the browser's infrequent timeupdate events.
      if (loop.end !== undefined) timer = window.setInterval(monitor, 50);
      else if (isLive()) timer = window.setInterval(monitor, 1000);
    }
    render();
  }

  function monitor() {
    if (!loop) return;
    if (isLive() && startExpired(video, loop.start)) {
      setLoop();
      notify('Loop expired. Set A again.', 'marker', 'warning');
      return;
    }
    if (loop.end === undefined || video.seeking || video.currentTime < loop.end) return;
    const ended = video.ended;
    if (video.paused && !ended) return;
    seekToPosition(video, loop.start);
    if (ended)
      void video.play().catch(() => notify('Press play to restart the loop.', 'repeat', 'warning'));
  }

  function markA() {
    if (video.readyState < 1) return notify('Wait for the video to load.', 'marker', 'warning');
    const start = video.currentTime;
    const replacingVideo = repeat.checked;
    setLoop({ start });
    notify(
      replacingVideo
        ? 'Loop start set. Video repeat off.'
        : `A set at ${formatFrameTime(start)}. Set B next.`,
      'marker',
    );
  }

  function markB() {
    if (video.readyState < 1) return notify('Wait for the video to load.', 'marker', 'warning');
    const time = video.currentTime;
    if (!loop) return notify('Set the loop start (A) first.', 'marker', 'warning');
    if (time <= loop.start) return notify('Move past A before setting B.', 'marker', 'warning');
    const { start } = loop;
    setLoop({ start, end: time });
    seekToPosition(video, start);
    const times = `${formatFrameTime(start)}–${formatFrameTime(time)}`;
    notify(video.paused ? 'Press play to repeat A–B.' : `Looping ${times}`, 'repeat');
  }

  function clearLoop() {
    if (!loop) return notify('There’s no A–B loop to clear.', 'repeat', 'info');
    setLoop();
    notify('Both loop points cleared.', 'repeat');
  }

  start.onclick = markA;
  end.onclick = markB;
  clear.onclick = clearLoop;
  repeat.onchange = () => {
    const replacedLoop = !!loop;
    video.loop = repeat.checked;
    setLoop();
    if (replacedLoop) notify('Now repeating the whole video.', 'repeat');
    else
      notify(
        repeat.checked ? 'Video will repeat at the end.' : 'Video will stop at the end.',
        'repeat',
      );
  };
  video.addEventListener('ended', monitor);
  video.addEventListener('progress', () => {
    if (loop && isLive()) renderMarkers(range, video.duration, loop);
  });
  video.addEventListener('durationchange', () => {
    repeat.disabled = isLive();
    if (repeat.disabled) video.loop = repeat.checked = false;
    render();
  });
  render();
  return { markA, markB, clearLoop };
}
