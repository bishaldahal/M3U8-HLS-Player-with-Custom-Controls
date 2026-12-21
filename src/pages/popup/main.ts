import { actionIcon } from '../../lib/action-icon';
import '../../lib/ui-feedback.css';
import { ext } from '../../lib/browser';
import { groupDetected, type DetectedGroup, type DetectedStream } from '../../lib/detected';
import type { MediaKind, Rendition } from '../../lib/playlist';
import { loadHistory, loadSettings, saveSettings, type HistoryEntry } from '../../lib/settings';
import { detectStreamType, safeUrlParse } from '../../lib/stream';
import { formatRelativeTime, formatTime } from '../../lib/time';
import { toast } from '../../lib/ui-feedback';
import { setupTheme } from '../../lib/theme';

const RECENT_COUNT = 5;
// Firefox MV3 leaves host permissions ungranted until the user allows them.
const HOST_PERMISSIONS: chrome.permissions.Permissions = { origins: ['<all_urls>'] };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let statusTimer: ReturnType<typeof setTimeout> | undefined;

async function openPlayer(url: string): Promise<void> {
  try {
    await ext.tabs.create({ url: `${ext.runtime.getURL('player.html')}#${url}` });
    window.close();
  } catch {
    toast.error('Could not open the player');
  }
}

function emptyMessage(text: string, hint?: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'history-empty';
  el.textContent = text;
  if (hint) {
    const small = document.createElement('small');
    small.textContent = hint;
    el.append(document.createElement('br'), small);
  }
  return el;
}

function renderHistoryItem(entry: HistoryEntry): HTMLElement {
  const item = el('button', 'history-item');
  const source = safeUrlParse(entry.url);
  const unnamed = !entry.customTitle && (!entry.title || entry.title === 'Untitled Stream');
  const displayTitle = unnamed && source ? streamName(entry.url) : entry.customTitle || entry.title;

  const info = document.createElement('span');
  info.className = 'history-info';

  const title = document.createElement('span');
  title.className = 'history-title';
  title.textContent = displayTitle;
  title.title = entry.url;

  const meta = document.createElement('span');
  meta.className = 'history-meta';
  const timeText =
    entry.duration > 0
      ? `${formatTime(entry.currentTime)} / ${formatTime(entry.duration)}`
      : `${formatTime(entry.currentTime)} (Live)`;
  meta.textContent = [unnamed && source?.hostname, timeText, formatRelativeTime(entry.timestamp)]
    .filter(Boolean)
    .join(' • ');

  info.append(title, meta);
  item.appendChild(info);
  item.setAttribute('aria-label', `Play ${displayTitle}, ${timeText}`);
  if (entry.duration > 0) {
    const progress = document.createElement('progress');
    progress.className = 'history-progress';
    progress.max = entry.duration;
    progress.value = entry.currentTime;
    progress.setAttribute('aria-hidden', 'true');
    info.append(progress);
  }

  item.addEventListener('click', () => openPlayer(entry.url));
  return streamActions(item, entry.url, displayTitle);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function streamActions(item: HTMLButtonElement, url: string, name: string): HTMLElement {
  const play = el('span', 'stream-play');
  play.append(actionIcon('play'));
  item.prepend(play);
  const copy = el('button', 'copy-link', 'Copy');
  copy.title = 'Copy stream URL';
  copy.setAttribute('aria-label', `Copy stream URL for ${name}`);
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Stream URL copied');
    } catch {
      toast.error('Could not copy the stream URL');
    }
  });
  const row = el('div', 'stream-actions');
  row.append(item, copy);
  return row;
}

function streamName(url: string): string {
  const { pathname } = new URL(url);
  const filename = pathname.split('/').pop() || pathname;
  try {
    return decodeURIComponent(filename);
  } catch {
    return filename;
  }
}

function qualityRange(renditions: Rendition[]): string | null {
  const heights = renditions.flatMap((r) => (r.height ? [r.height] : []));
  if (!heights.length) return null;
  const [min, max] = [Math.min(...heights), Math.max(...heights)];
  return min === max ? `${max}p` : `${min}p–${max}p`;
}

const MEDIA_LABEL: Record<MediaKind, string> = {
  audio: 'Audio',
  video: 'Video',
  combined: 'A+V',
  unknown: 'Unknown',
};

const MEDIA_DESCRIPTION: Record<MediaKind, string> = {
  audio: 'Audio only',
  video: 'Video only',
  combined: 'Audio and video',
  unknown: 'Unknown media type',
};

function masterMediaKind(renditions: Rendition[]): MediaKind {
  const hasAudio = renditions.some((r) => r.kind === 'audio' || r.kind === 'combined');
  const hasVideo = renditions.some((r) => r.kind === 'video' || r.kind === 'combined');
  if (hasAudio && hasVideo) return 'combined';
  if (hasAudio) return 'audio';
  if (hasVideo) return 'video';
  return 'unknown';
}

/** What a stream holds, as far as its playlist tells. */
function summarize(stream: DetectedStream): { mediaKind: MediaKind; detail: string | null } {
  const playlist = stream.playlist;
  if (playlist?.kind === 'master') {
    const range = qualityRange(playlist.renditions);
    const audio = playlist.renditions.filter((r) => r.kind === 'audio').length;
    const parts = ['Master', range, audio > 1 && `${audio} audio`].filter(Boolean);
    return { mediaKind: masterMediaKind(playlist.renditions), detail: parts.join(' · ') };
  }
  if (playlist?.kind === 'media') {
    return { mediaKind: playlist.mediaKind, detail: null };
  }
  return { mediaKind: 'unknown', detail: null };
}

function bindOpen(item: HTMLElement, stream: DetectedStream, tabId: number): void {
  const open = async () => {
    try {
      // Wait for the reply: closing the popup first can drop the message on Firefox.
      const res = (await ext.runtime.sendMessage({
        command: 'PLAY_STREAM',
        url: stream.url,
        streamType: stream.type,
        tabId,
      })) as { success?: boolean; error?: string } | undefined;
      if (res && !res.success) throw new Error(res.error);
      window.close();
    } catch (error) {
      console.error('Failed to open detected stream:', error);
      toast.error('Could not open this stream');
    }
  };
  item.addEventListener('click', (e) => {
    e.stopPropagation();
    void open();
  });
}

function renderTrack(stream: DetectedStream, rendition: Rendition, tabId: number): HTMLElement {
  const name = rendition.label || streamName(stream.url);
  const kind = rendition.kind === 'subtitles' ? 'Subtitles' : MEDIA_DESCRIPTION[rendition.kind];
  const item = el('button', 'detected-track');
  item.append(el('span', 'track-name', name), el('span', 'track-kind', kind));
  item.title = stream.url;
  item.setAttribute('aria-label', `Play ${name}, ${kind}`);
  bindOpen(item, stream, tabId);
  return streamActions(item, stream.url, `${name}, ${kind}`);
}

function renderTracks(tracks: DetectedGroup['tracks'], tabId: number): HTMLElement {
  const details = el('details', 'detected-tracks');
  const summary = el(
    'summary',
    'detected-tracks-summary',
    `${tracks.length} available ${tracks.length === 1 ? 'track' : 'tracks'}`,
  );
  const list = el('div', 'track-list');
  list.append(...tracks.map(({ stream, rendition }) => renderTrack(stream, rendition, tabId)));
  details.append(summary, list);
  return details;
}

function renderDetectedItem({ stream, tracks }: DetectedGroup, tabId: number): HTMLElement {
  const wrap = el('div', 'detected-group');
  const item = el('button', 'detected-item');

  const { hostname } = new URL(stream.url);
  const name = streamName(stream.url);
  const { mediaKind, detail } = summarize(stream);
  const badge = MEDIA_LABEL[mediaKind];
  const mediaDescription = MEDIA_DESCRIPTION[mediaKind];
  const headerCount = Object.keys(stream.headers).length;
  item.title = stream.url;
  item.setAttribute(
    'aria-label',
    `Play ${mediaDescription.toLowerCase()} ${stream.type.toUpperCase()} ${name} from ${hostname}` +
      (detail ? `, ${detail}` : '') +
      (headerCount ? ` with ${headerCount} site headers` : ''),
  );

  const info = el('span', 'detected-info');
  const top = el('span', 'detected-top');
  const displayName = el('span', 'detected-name', name);
  displayName.title = name;
  top.append(displayName, el('span', 'detected-type', stream.type.toUpperCase()));
  const summary = el('span', 'detected-summary');
  const kind = el('span', `detected-kind detected-kind-${mediaKind}`, badge);
  kind.title = mediaDescription;
  if (mediaKind !== 'unknown') summary.append(kind);
  if (detail) summary.append(el('span', 'detected-detail', detail));
  info.append(top);
  if (summary.childElementCount) info.append(summary);
  const meta = el('span', 'detected-meta');
  meta.append(
    el('span', 'detected-host', hostname),
    el('span', 'detected-time', formatRelativeTime(stream.seenAt)),
  );
  if (headerCount) {
    const headers = el('span', 'detected-headers', `${headerCount} site headers`);
    headers.title = `Sent the way the page sent them: ${Object.keys(stream.headers).join(', ')}`;
    meta.append(headers);
  }
  info.append(meta);
  item.append(info);
  bindOpen(item, stream, tabId);
  wrap.append(streamActions(item, stream.url, name));

  if (tracks.length) wrap.append(renderTracks(tracks, tabId));
  return wrap;
}

async function renderDetected(): Promise<void> {
  const list = $<HTMLElement>('detected-list');
  const hint = $<HTMLElement>('detect-hint');
  const count = $<HTMLElement>('detection-count');
  const { detectStreams: enabled, inspectHlsPlaylists } = await loadSettings();
  $<HTMLInputElement>('detect-streams').checked = enabled;
  $<HTMLButtonElement>('advanced-detection-options').hidden = !enabled || inspectHlsPlaylists;
  list.replaceChildren();
  count.textContent = '';
  if (!enabled) {
    hint.textContent = 'Stream detection is off.';
    return;
  }
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  const streams =
    tab?.id === undefined
      ? []
      : ((await ext.runtime.sendMessage({ command: 'GET_DETECTED', tabId: tab.id })) as
          DetectedStream[] | undefined);
  if (!streams?.length) {
    hint.textContent = 'No streams yet. Play a video, then reopen this popup.';
    return;
  }
  const groups = groupDetected(streams);
  count.textContent = String(groups.length);
  hint.textContent = '';
  list.replaceChildren(...groups.map((g) => renderDetectedItem(g, tab!.id!)));
}

function bindDetectToggle(): void {
  const toggle = $<HTMLInputElement>('detect-streams');
  toggle.addEventListener('change', () => {
    void saveSettings({ detectStreams: toggle.checked })
      .catch((error: unknown) => {
        console.error('Failed to change stream detection:', error);
        toast.error('Could not change stream detection');
      })
      .finally(() => void renderDetected());
  });
}

async function renderAccessBanner(): Promise<void> {
  $<HTMLElement>('access-banner').hidden = await ext.permissions.contains(HOST_PERMISSIONS);
}

function bindAccessButton(): void {
  $<HTMLButtonElement>('grant-access').addEventListener('click', () => {
    void ext.permissions
      .request(HOST_PERMISSIONS)
      .catch((error: unknown) => {
        console.error('Failed to request site access:', error);
        toast.error('Could not request site access');
      })
      .finally(() => void renderAccessBanner());
  });
}

async function renderHistory(): Promise<void> {
  const list = $<HTMLElement>('history-list');
  list.replaceChildren(emptyMessage('Loading...'));

  try {
    const history = await loadHistory();
    if (history.length === 0) {
      list.replaceChildren(emptyMessage('No recent streams'));
      return;
    }
    const items = history.slice(0, RECENT_COUNT).map(renderHistoryItem);
    list.replaceChildren(...items);
  } catch (error) {
    console.error('Error loading history:', error);
    list.replaceChildren(emptyMessage('Error loading history', 'Please try again'));
  }
}

async function saveSubtitleSize(fontSize: number): Promise<void> {
  const savingIndicator = $<HTMLElement>('saving-indicator');
  const saveStatus = $<HTMLElement>('save-status');
  savingIndicator.classList.add('visible');
  saveStatus.classList.remove('visible');

  clearTimeout(statusTimer);
  try {
    await saveSettings({ subtitleSettings: { fontSize } });
    saveStatus.classList.add('visible');
    statusTimer = setTimeout(() => saveStatus.classList.remove('visible'), 2000);
  } catch (error) {
    console.error('Error saving subtitle size:', error);
    toast.error('Failed to save subtitle size');
  } finally {
    savingIndicator.classList.remove('visible');
  }
}

function bindStreamForm(): void {
  const input = $<HTMLInputElement>('stream-url');
  if (
    matchMedia('(hover: hover) and (pointer: fine)').matches &&
    document.activeElement === document.body
  ) {
    input.focus({ preventScroll: true });
  }
  input.addEventListener('input', () => input.setCustomValidity(''));
  $<HTMLFormElement>('open-stream').addEventListener('submit', (event) => {
    event.preventDefault();
    const url = input.value.trim();
    const parsed = safeUrlParse(url);
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || !detectStreamType(url)) {
      input.setCustomValidity('Enter an HTTP or HTTPS link to a .m3u8 or .mpd stream.');
      input.reportValidity();
      return;
    }
    void openPlayer(url);
  });
}

function bindNavigation(): void {
  $<HTMLButtonElement>('open-options').addEventListener('click', () => {
    void ext.runtime.openOptionsPage();
    window.close();
  });

  const destinations = {
    'all-history': 'options.html#history',
    'advanced-detection-options': 'options.html#advanced-detection',
    'open-shortcuts': 'shortcuts.html',
  };
  for (const [id, path] of Object.entries(destinations)) {
    $<HTMLButtonElement>(id).addEventListener('click', () => {
      void ext.tabs.create({ url: ext.runtime.getURL(path) });
      window.close();
    });
  }
}

async function setupSubtitleControls(): Promise<void> {
  const slider = $<HTMLInputElement>('subtitle-size');
  const sliderValue = $<HTMLElement>('subtitle-size-value');
  const toggle = $<HTMLInputElement>('subtitles-enabled');

  slider.addEventListener('input', () => {
    sliderValue.textContent = `${slider.value}%`;
  });
  slider.addEventListener('change', () => {
    void saveSubtitleSize(slider.valueAsNumber);
  });

  toggle.addEventListener('change', async () => {
    toggle.disabled = true;
    try {
      await saveSettings({ subtitlesEnabled: toggle.checked });
    } catch (error) {
      console.error('Error saving subtitle enabled state:', error);
      toggle.checked = !toggle.checked;
      toast.error('Failed to save subtitle setting');
    } finally {
      toggle.disabled = false;
    }
  });

  try {
    const settings = await loadSettings();
    const fontSize = settings.subtitleSettings.fontSize || 100;
    slider.value = String(fontSize);
    sliderValue.textContent = `${fontSize}%`;
    toggle.checked = settings.subtitlesEnabled !== false;
  } catch (error) {
    console.error('Error loading subtitle settings:', error);
    toast.error('Failed to load subtitle settings');
  }
}

async function init(): Promise<void> {
  setupTheme();
  bindStreamForm();
  bindNavigation();
  await setupSubtitleControls();
  bindAccessButton();
  void renderAccessBanner().catch((error: unknown) => {
    console.error('Error checking site access:', error);
  });

  bindDetectToggle();
  await Promise.all([
    renderDetected().catch((error) => {
      console.error('Error loading detected streams:', error);
      $('detect-hint').textContent = 'Could not load streams for this tab.';
    }),
    renderHistory(),
  ]);
}

void init();
