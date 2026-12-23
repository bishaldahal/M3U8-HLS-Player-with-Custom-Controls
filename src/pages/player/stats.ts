import { actionIcon } from '../../lib/action-icon';
import type { MediaType } from '../../lib/stream';
import { playbackStats, statsText, type Stat } from './playback-stats';
import { isLive } from './state';
import type { StreamVideoElement } from './types';

// One bar per refresh, with the newest sample on the right.
function createTrend() {
  const capacity = 30;
  const canvas = document.createElement('canvas');
  canvas.width = capacity * 3;
  canvas.height = 14;
  canvas.title = 'Last 30 samples, scaled to the highest value';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  const samples: number[] = [];
  function add(sample: number) {
    if (!context) return;
    samples.push(sample);
    if (samples.length > capacity) samples.shift();
    const peak = Math.max(...samples);
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!peak) return;
    context.fillStyle = '#73ceff';
    samples.forEach((value, i) => {
      const x = (capacity - samples.length + i) * 3;
      context.fillRect(x, canvas.height, 2, -Math.round((canvas.height * value) / peak));
    });
  }
  return { canvas, add };
}

function createRow(list: HTMLElement, label: string) {
  const term = document.createElement('dt');
  term.textContent = label;
  const detail = document.createElement('dd');
  const text = document.createTextNode('');
  detail.append(text);
  list.append(term, detail);
  let trend: ReturnType<typeof createTrend> | undefined;
  return ({ value, sample }: Stat) => {
    term.hidden = detail.hidden = !value;
    if (text.data !== value) text.data = value ?? '';
    if (!value || sample == null) return;
    if (!trend) {
      trend = createTrend();
      detail.prepend(trend.canvas);
    }
    trend.add(sample);
  };
}

type MediaButton = HTMLElement & { handleClick(): void };

export function setupPlayerStats(
  controller: HTMLElement,
  video: StreamVideoElement,
  type: MediaType,
) {
  const toggle = controller.querySelector<MediaButton>('#stats-button')!;
  const panel = controller.querySelector<HTMLElement>('#player-stats')!;
  const copy = panel.querySelector<MediaButton>('#copy-stats')!;
  const close = panel.querySelector<MediaButton>('#close-stats')!;
  const list = panel.querySelector('dl')!;
  close.append(actionIcon('close'));

  let timer: number | undefined;
  let stats: Stat[] = [];
  function setOpen(open: boolean) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    window.clearInterval(timer);
    if (!open) {
      if (panel.contains(document.activeElement)) toggle.focus();
      return;
    }

    list.replaceChildren();
    const rows = new Map<string, ReturnType<typeof createRow>>();
    function refresh() {
      stats = playbackStats(video, type, isLive());
      for (const stat of stats) {
        let update = rows.get(stat.label);
        if (!update) {
          update = createRow(list, stat.label);
          rows.set(stat.label, update);
        }
        update(stat);
      }
    }
    refresh();
    timer = window.setInterval(refresh, 1000);
  }

  // Media Chrome invokes handleClick for pointer, Enter and Space activation.
  toggle.handleClick = () => setOpen(Boolean(panel.hidden));
  close.handleClick = () => setOpen(false);
  copy.handleClick = async () => {
    try {
      await navigator.clipboard.writeText(statsText(stats));
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Copy failed';
    }
    window.setTimeout(() => {
      copy.textContent = 'Copy stats';
    }, 1500);
  };
  controller.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden && !event.defaultPrevented) setOpen(false);
  });
}
