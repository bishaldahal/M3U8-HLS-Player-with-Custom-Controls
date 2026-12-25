import { ext } from './browser';
import { getStorage, withStorageLock } from './storage';
import { getUrlKey, parseStreamUrl } from './stream';

export interface SubtitleSettings {
  fontSize: number;
  fontColor: string;
  backgroundColor: string;
  backgroundOpacity: number;
  fontFamily: string;
  edgeStyle: string;
}

export const QUALITY_OPTIONS = [
  'auto',
  'highest',
  'lowest',
  '1440p',
  '1080p',
  '720p',
  '480p',
  '360p',
] as const;

export interface PlayerSettings {
  volume: number;
  muted: boolean;
  playbackRate: number;
  frameStep: number;
  /** Zero uses observed timestamps. */
  frameRateOverride: number;
  preferredQuality: (typeof QUALITY_OPTIONS)[number];
  saveHistory: boolean;
  saveHistoryInIncognito: boolean;
  /** Minutes of live stream to keep buffering and retain while paused; 0 uses engine defaults. */
  liveBufferWhilePausedMinutes: number;
  /** Remember the Referer/Origin of the page a stream link was opened from (opt-in). */
  rememberLinkSiteHeaders: boolean;
  /** Open .m3u8/.mpd links and addresses in the player (opt-out). */
  openStreamLinks: boolean;
  /** List the streams pages play in the popup (opt-out). */
  detectStreams: boolean;
  /** Fetch detected HLS playlists once to identify their qualities and audio tracks (opt-in). */
  inspectHlsPlaylists: boolean;
  subtitlesEnabled: boolean;
  subtitleSettings: SubtitleSettings;
}

export interface HistoryEntry {
  url: string;
  title: string;
  customTitle: string | null;
  currentTime: number;
  duration: number;
  timestamp: number;
  pinned: boolean;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export const SETTINGS_KEY = 'playerSettings';
export const HISTORY_KEY = 'watchHistory';
export const MIN_PLAYBACK_RATE = 0.1;
export const MAX_PLAYBACK_RATE = 10;
export const MAX_HISTORY_ENTRIES = 50;
const QUOTA_WARNING_BYTES = 5 * 1024 * 1024;

export const DEFAULT_SETTINGS: Readonly<PlayerSettings> = Object.freeze({
  volume: 1.0,
  muted: false,
  playbackRate: 1.0,
  frameStep: 1,
  frameRateOverride: 0,
  preferredQuality: 'auto',
  saveHistory: true,
  saveHistoryInIncognito: false,
  // ~3 min of 1080p stays within the browser's ~150 MB SourceBuffer quota.
  liveBufferWhilePausedMinutes: 3,
  rememberLinkSiteHeaders: false,
  openStreamLinks: true,
  detectStreams: true,
  inspectHlsPlaylists: false,
  subtitlesEnabled: true,
  subtitleSettings: Object.freeze({
    fontSize: 100,
    fontColor: '#ffffff',
    backgroundColor: '#000000',
    backgroundOpacity: 80,
    fontFamily: 'sans-serif',
    edgeStyle: 'none',
  }),
});

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
export const MAX_LIVE_BUFFER_MINUTES = 30;

export function validateSettings(settings: DeepPartial<PlayerSettings>): string[] {
  const errors: string[] = [];
  const inRange = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && v >= min && v <= max;

  if (settings.volume !== undefined && !inRange(settings.volume, 0, 1)) {
    errors.push('volume must be between 0 and 1');
  }
  if (
    settings.playbackRate !== undefined &&
    !inRange(settings.playbackRate, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE)
  ) {
    errors.push(`playbackRate must be between ${MIN_PLAYBACK_RATE} and ${MAX_PLAYBACK_RATE}`);
  }
  if (
    settings.preferredQuality !== undefined &&
    !QUALITY_OPTIONS.includes(settings.preferredQuality)
  ) {
    errors.push('Invalid preferred video quality');
  }
  if (
    settings.frameStep !== undefined &&
    (!Number.isInteger(settings.frameStep) || !inRange(settings.frameStep, 1, 120))
  ) {
    errors.push('Frame step must be a whole number from 1 to 120');
  }
  if (
    settings.frameRateOverride !== undefined &&
    settings.frameRateOverride !== 0 &&
    !inRange(settings.frameRateOverride, 1, 240)
  ) {
    errors.push('Frame rate must be automatic or between 1 and 240 FPS');
  }
  const liveMinutes = settings.liveBufferWhilePausedMinutes;
  if (
    liveMinutes !== undefined &&
    !(Number.isInteger(liveMinutes) && inRange(liveMinutes, 0, MAX_LIVE_BUFFER_MINUTES))
  ) {
    errors.push(
      `liveBufferWhilePausedMinutes must be a whole number between 0 and ${MAX_LIVE_BUFFER_MINUTES}`,
    );
  }

  const sub = settings.subtitleSettings;
  if (sub) {
    if (sub.fontSize !== undefined && !inRange(sub.fontSize, 50, 400)) {
      errors.push('subtitleSettings.fontSize must be between 50 and 400');
    }
    if (sub.backgroundOpacity !== undefined && !inRange(sub.backgroundOpacity, 0, 100)) {
      errors.push('subtitleSettings.backgroundOpacity must be between 0 and 100');
    }
    if (sub.fontColor !== undefined && !HEX_COLOR.test(sub.fontColor)) {
      errors.push('subtitleSettings.fontColor must be a valid hex color');
    }
    if (sub.backgroundColor !== undefined && !HEX_COLOR.test(sub.backgroundColor)) {
      errors.push('subtitleSettings.backgroundColor must be a valid hex color');
    }
  }
  return errors;
}

export function deepMerge<T extends object>(target: T, source: DeepPartial<T>): T {
  const result = { ...target } as Record<string, unknown>;
  for (const [key, value] of Object.entries(source)) {
    const current = result[key];
    result[key] =
      value && typeof value === 'object' && !Array.isArray(value)
        ? deepMerge((current as object) ?? {}, value as object)
        : value;
  }
  return result as T;
}

async function readSettings(): Promise<PlayerSettings> {
  const result = await getStorage().get([SETTINGS_KEY]);
  return deepMerge(
    structuredClone(DEFAULT_SETTINGS) as PlayerSettings,
    (result[SETTINGS_KEY] as DeepPartial<PlayerSettings>) ?? {},
  );
}

export async function loadSettings(): Promise<PlayerSettings> {
  try {
    return await readSettings();
  } catch (error) {
    console.error('Failed to load settings:', error);
    return structuredClone(DEFAULT_SETTINGS) as PlayerSettings;
  }
}

export async function saveSettings(settings: DeepPartial<PlayerSettings>): Promise<void> {
  const errors = validateSettings(settings);
  if (errors.length) {
    throw new Error(`Invalid settings: ${errors.join(', ')}`);
  }
  await withStorageLock(SETTINGS_KEY, async () => {
    const updated = deepMerge(await readSettings(), settings);
    await warnIfStorageHigh();
    await getStorage().set({ [SETTINGS_KEY]: updated });
  });
}

export async function resetSettings(): Promise<void> {
  await withStorageLock(SETTINGS_KEY, () =>
    getStorage().set({ [SETTINGS_KEY]: structuredClone(DEFAULT_SETTINGS) }),
  );
}

async function warnIfStorageHigh(): Promise<void> {
  try {
    const bytes = (await getStorage().getBytesInUse?.([SETTINGS_KEY, HISTORY_KEY])) ?? 0;
    if (bytes > QUOTA_WARNING_BYTES) {
      console.warn(`Storage usage is high: ${(bytes / 1024 / 1024).toFixed(2)}MB`);
    }
  } catch {
    // getBytesInUse is not available in every browser.
  }
}

export function sortHistory(history: HistoryEntry[]): HistoryEntry[] {
  return [...history].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.timestamp - a.timestamp;
  });
}

async function readHistory(): Promise<HistoryEntry[]> {
  const result = await getStorage().get([HISTORY_KEY]);
  return sortHistory((result[HISTORY_KEY] as HistoryEntry[]) ?? []);
}

// Only display reads may fall back to an empty list. A failed read must never overwrite storage.
export async function loadHistory(): Promise<HistoryEntry[]> {
  try {
    return await readHistory();
  } catch (error) {
    console.error('Failed to load history:', error);
    return [];
  }
}

async function writeHistory(history: HistoryEntry[]): Promise<void> {
  await getStorage().set({ [HISTORY_KEY]: history });
}

async function isHistoryEnabled(): Promise<boolean> {
  const settings = await loadSettings();
  return (
    settings.saveHistory && (!ext?.extension?.inIncognitoContext || settings.saveHistoryInIncognito)
  );
}

export async function saveToHistory(
  url: string,
  title: string,
  currentTime: number,
  duration: number,
): Promise<void> {
  try {
    await withStorageLock(HISTORY_KEY, async () => {
      if (!(await isHistoryEnabled())) return;

      const history = await readHistory();
      const urlKey = getUrlKey(url);
      const existing = history.find((e) => getUrlKey(e.url) === urlKey);

      const entry: HistoryEntry = {
        url: parseStreamUrl(url).streamUrl,
        title: title || 'Untitled Stream',
        customTitle: existing?.customTitle ?? null,
        currentTime: Math.floor(currentTime),
        duration: Math.floor(duration) || 0,
        timestamp: Date.now(),
        pinned: existing?.pinned ?? false,
      };

      const next = [entry, ...history.filter((e) => getUrlKey(e.url) !== urlKey)].slice(
        0,
        MAX_HISTORY_ENTRIES,
      );
      await writeHistory(next);
    });
  } catch (error) {
    console.error('Failed to save to history:', error);
  }
}

export async function getResumePosition(url: string): Promise<number> {
  if (!(await isHistoryEnabled())) return 0;
  const urlKey = getUrlKey(url);
  const entry = (await loadHistory()).find((h) => getUrlKey(h.url) === urlKey);
  return entry?.currentTime ?? 0;
}

/** Returns false when the entry is pinned and `force` is not set. */
export async function deleteHistoryEntry(url: string, force = false): Promise<boolean> {
  return withStorageLock(HISTORY_KEY, async () => {
    const history = await readHistory();
    if (!force && history.find((e) => e.url === url)?.pinned) return false;
    await writeHistory(history.filter((e) => e.url !== url));
    return true;
  });
}

export async function renameHistoryEntry(url: string, newTitle: string): Promise<void> {
  return withStorageLock(HISTORY_KEY, async () => {
    const history = await readHistory();
    const entry = history.find((e) => e.url === url);
    if (!entry) return;
    entry.customTitle = newTitle.trim() || null;
    await writeHistory(history);
  });
}

export async function toggleHistoryPin(url: string): Promise<boolean> {
  return withStorageLock(HISTORY_KEY, async () => {
    const history = await readHistory();
    const entry = history.find((e) => e.url === url);
    if (!entry) return false;
    entry.pinned = !entry.pinned;
    await writeHistory(history);
    return entry.pinned;
  });
}

/** Clears all unpinned entries. */
export async function clearHistory(): Promise<void> {
  return withStorageLock(HISTORY_KEY, async () => {
    const history = await readHistory();
    await writeHistory(history.filter((e) => e.pinned));
  });
}
