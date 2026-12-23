import { formatTime } from '../../lib/time';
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

export function setupRepeat(video: HTMLVideoElement, notify: (message: string) => void) {
  const range = document.querySelector<HTMLElement>('media-time-range')!;
  const start = document.querySelector<HTMLButtonElement>('#mark-a')!;
  const end = document.querySelector<HTMLButtonElement>('#mark-b')!;
  const clear = document.querySelector<HTMLButtonElement>('#clear-loop')!;
  const repeat = document.querySelector<HTMLInputElement>('#repeat-video')!;
  let loop: Loop | undefined;
  let timer: number | undefined;

  function render() {
    start.textContent = loop ? 'A ' + formatTime(loop.start) : 'Set A';
    end.textContent = loop?.end === undefined ? 'Set B' : 'B ' + formatTime(loop.end);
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
      notify('A–B repeat cleared. The start has expired.');
      return;
    }
    if (loop.end === undefined || video.seeking || video.currentTime < loop.end) return;
    const ended = video.ended;
    if (video.paused && !ended) return;
    seekToPosition(video, loop.start);
    if (ended) void video.play().catch(() => notify('Press play to repeat.'));
  }

  function markA() {
    if (video.readyState < 1) return notify('Wait for the video to load.');
    setLoop({ start: video.currentTime });
    notify('Start set at ' + formatTime(video.currentTime));
  }

  function markB() {
    if (video.readyState < 1) return notify('Wait for the video to load.');
    const time = video.currentTime;
    if (!loop || time <= loop.start) return notify('Set A before the end point.');
    const { start } = loop;
    setLoop({ start, end: time });
    seekToPosition(video, start);
    notify('Repeating ' + formatTime(start) + ' – ' + formatTime(time));
  }

  function clearLoop() {
    setLoop();
    notify('A–B repeat cleared');
  }

  start.onclick = markA;
  end.onclick = markB;
  clear.onclick = clearLoop;
  repeat.onchange = () => {
    if (repeat.checked) setLoop();
    video.loop = repeat.checked;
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
