import { setupTheme } from '../../lib/theme';
import './player.css';
import { ext } from '../../lib/browser';
import {
  getResumePosition,
  loadSettings,
  saveSettings,
  saveToHistory,
  type PlayerSettings,
  type SubtitleSettings,
} from '../../lib/settings';
import {
  detectMediaType,
  isManifestType,
  parseStreamUrl,
  safeUrlParse,
  streamName,
  SUPPORTED_MEDIA,
  type MediaType,
} from '../../lib/stream';
import { buildCueCss } from '../../lib/subtitles';
import { setupDashDrm } from './drm';
import { clearPlaybackErrorUI, setSiteHeadersAction, showFatalError } from './errors';
import { setupPlayerGestures } from './gestures';
import { setupPlaybackTools } from './tools';
import { setupKeyboard } from './keyboard';
import {
  createStreamElement,
  preserveDashBufferOnQualityChange,
  setupPlaybackErrorHandlers,
  trackPlaybackResumePosition,
} from './media';
import { PlaybackSpeed } from './playback-speed';
import { applyPreferredQuality } from './quality';
import { setupReviewPrompt } from './review';
import { showSiteHeadersDialog } from './site-headers';
import { isLive, state } from './state';
import { setupPlayerStats } from './stats';
import type { StreamVideoElement } from './types';

const HISTORY_SAVE_DEBOUNCE_MS = 1000;
const HISTORY_SAVE_INTERVAL_MS = 30_000;
const MEDIA_PREFS_SAVE_DEBOUNCE_MS = 300;
const SUBTITLE_STYLE_ID = 'subtitle-custom-style';

let historySaveTimer: ReturnType<typeof setTimeout> | undefined;

function saveHistoryNow(): void {
  const { video, streamUrl, streamTitle } = state;
  if (video && streamUrl) {
    void saveToHistory(streamUrl, streamTitle, video.currentTime, video.duration || 0);
  }
}

function debouncedSaveHistory(): void {
  clearTimeout(historySaveTimer);
  historySaveTimer = setTimeout(saveHistoryNow, HISTORY_SAVE_DEBOUNCE_MS);
}

function subtitleTracks(video: HTMLVideoElement): TextTrack[] {
  return Array.from(video.textTracks ?? []).filter(
    (t) => t.kind === 'subtitles' || t.kind === 'captions',
  );
}

function applySubtitleStyles(subtitleSettings: SubtitleSettings): void {
  const video = state.video;
  if (!video) return;
  // The real <video> lives in the custom element's shadow root.
  const root: ShadowRoot | Document = video.shadowRoot ?? document;
  root.getElementById(SUBTITLE_STYLE_ID)?.remove();

  const style = document.createElement('style');
  style.id = SUBTITLE_STYLE_ID;
  style.textContent = buildCueCss(subtitleSettings);
  (video.shadowRoot ?? document.head).appendChild(style);
}

function applySettings(settings: PlayerSettings, speed: PlaybackSpeed): void {
  const video = state.video;
  if (!video) return;

  video.volume = settings.volume;
  video.muted = settings.muted;
  speed.applyPreference(settings.playbackRate);

  if (settings.subtitlesEnabled) {
    applySubtitleStyles(settings.subtitleSettings);
  } else {
    subtitleTracks(video).forEach((t) => (t.mode = 'disabled'));
  }
}

function enableSubtitles(settings: PlayerSettings): void {
  const video = state.video;
  if (!video) return;
  subtitleTracks(video).forEach(
    (t) => (t.mode = settings.subtitlesEnabled ? 'showing' : 'disabled'),
  );
  if (settings.subtitlesEnabled) applySubtitleStyles(settings.subtitleSettings);
}

/** hls.js loads subtitle fragments on demand, so wait for cues after a seek. */
function waitForSubtitleCues(video: StreamVideoElement, timeoutMs = 2000): Promise<void> {
  const api = video.api;
  if (!api?.once) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => resolve();
    api.once!('hlsSubtitleFragProcessed', done);
    api.once!('hlsCuesParsed', done);
    setTimeout(done, timeoutMs);
  });
}

async function resumeFromWatchHistory(position: number, settings: PlayerSettings): Promise<void> {
  const video = state.video!;
  video.currentTime = position;
  await new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
  if (state.streamType === 'hls') await waitForSubtitleCues(video);
  enableSubtitles(settings);
  setTimeout(() => enableSubtitles(settings), 300);
}

/** Upper bound for hls.js buffered bytes; browsers also cap SourceBuffer size (~150 MB video). */
const LIVE_BUFFER_MAX_BYTES = 150e6;

/** Buffer ahead while paused and keep played content, so a long pause can resume where it was. */
function applyLiveBuffer(video: StreamVideoElement, minutes: number): void {
  const api = video.api;
  if (!api || minutes <= 0) return;
  const seconds = minutes * 60;
  if (api.updateSettings) {
    api.updateSettings({
      streaming: {
        scheduling: { scheduleWhilePaused: true },
        buffer: {
          bufferToKeep: seconds,
          bufferTimeDefault: seconds,
          bufferTimeAtTopQuality: seconds,
          bufferTimeAtTopQualityLongForm: seconds,
        },
      },
    });
  } else if (api.config) {
    const config = api.config;
    config.maxBufferLength = seconds;
    config.maxMaxBufferLength = Math.max(Number(config.maxMaxBufferLength) || 0, seconds);
    config.maxBufferSize = Math.max(Number(config.maxBufferSize) || 0, LIVE_BUFFER_MAX_BYTES);
  }
}

function setupLiveTimeDisplay(video: HTMLVideoElement): void {
  const display = document.querySelector('media-time-display');
  if (!display) return;

  video.addEventListener('timeupdate', () => {
    if (!isLive()) return;
    const seekable = display.getAttribute('mediaseekable');
    if (!seekable) return;
    const end = parseFloat(seekable.split(':')[1] ?? '');
    if (Number.isFinite(end)) {
      // Live times can be wall-clock based (DASH), so only show the offset from the live edge.
      display.removeAttribute('showduration');
      display.setAttribute('mediaduration', String(end));
      display.setAttribute('remaining', '');
    }
  });
}

function setupPlaybackPersistence(video: HTMLVideoElement, speed: PlaybackSpeed): void {
  const lastSavedPreferences: Partial<Pick<PlayerSettings, 'volume' | 'muted' | 'playbackRate'>> =
    {};
  let savePreferencesTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleMediaPreferencesSave = () => {
    clearTimeout(savePreferencesTimer);
    savePreferencesTimer = setTimeout(() => {
      lastSavedPreferences.volume = video.volume;
      lastSavedPreferences.muted = video.muted;
      lastSavedPreferences.playbackRate = speed.selected;
      void saveSettings({ ...lastSavedPreferences }).catch(console.error);
    }, MEDIA_PREFS_SAVE_DEBOUNCE_MS);
  };
  video.addEventListener('volumechange', scheduleMediaPreferencesSave);
  video.addEventListener('ratechange', scheduleMediaPreferencesSave);

  ext?.storage?.onChanged?.addListener((changes, areaName) => {
    const updatedSettings = changes.playerSettings?.newValue as PlayerSettings | undefined;
    if (areaName !== 'local' || !updatedSettings) return;
    // Ignore echoes of our own writes; applying them would fight an in-progress slider drag.
    const previousSettings = changes.playerSettings?.oldValue as
      Partial<PlayerSettings> | undefined;
    const hasExternalChange = (key: keyof typeof lastSavedPreferences) =>
      updatedSettings[key] !== previousSettings?.[key] &&
      updatedSettings[key] !== lastSavedPreferences[key];
    if (hasExternalChange('volume')) video.volume = updatedSettings.volume;
    if (hasExternalChange('muted')) video.muted = updatedSettings.muted;
    if (hasExternalChange('playbackRate')) speed.applyPreference(updatedSettings.playbackRate);
    if (updatedSettings.subtitlesEnabled) applySubtitleStyles(updatedSettings.subtitleSettings);
    else subtitleTracks(video).forEach((t) => (t.mode = 'disabled'));
  });

  video.textTracks?.addEventListener('addtrack', (event) => {
    setTimeout(async () => {
      const settings = await loadSettings();
      if (settings.subtitlesEnabled) {
        applySubtitleStyles(settings.subtitleSettings);
      } else if (event.track) {
        event.track.mode = 'disabled';
      }
    }, 100);
  });

  video.addEventListener('pause', debouncedSaveHistory);
  let lastSave = 0;
  video.addEventListener('timeupdate', () => {
    const now = Date.now();
    if (!video.paused && now - lastSave > HISTORY_SAVE_INTERVAL_MS) {
      lastSave = now;
      debouncedSaveHistory();
    }
  });

  window.addEventListener('beforeunload', saveHistoryNow);
}

function playStream(
  controller: HTMLElement,
  rawUrl: string,
  streamType: MediaType,
): StreamVideoElement | null {
  try {
    clearPlaybackErrorUI();
    const { streamUrl, title } = parseStreamUrl(rawUrl);

    state.streamType = streamType;
    state.streamUrl = rawUrl;
    const filename = isManifestType(streamType) ? null : streamName(streamUrl);
    state.streamTitle = title || filename || 'Untitled Stream';
    if (title || filename) document.title = state.streamTitle;

    const host = safeUrlParse(streamUrl)?.hostname;
    if (host) setSiteHeadersAction(() => void showSiteHeadersDialog(host));

    const video = createStreamElement(streamType);
    setupPlaybackErrorHandlers(video, streamType, streamUrl);
    if (streamType === 'dash') {
      video.addEventListener(
        'loadedmetadata',
        () =>
          preserveDashBufferOnQualityChange(
            video,
            Number(controller.getAttribute('liveedgeoffset')),
          ),
        { once: true },
      );
    }
    video.setAttribute('src', streamUrl);
    controller.appendChild(video);

    if (streamType === 'dash') void setupDashDrm(video, streamUrl);
    return video;
  } catch (error) {
    console.error('Failed to play stream:', error);
    showFatalError(
      'Error Loading Stream',
      `Failed to parse URL: ${(error as Error).message}`,
      `URL: ${rawUrl}`,
    );
    return null;
  }
}

async function init(): Promise<void> {
  setupTheme();
  const controller = document.querySelector<HTMLElement>('media-controller');
  if (!controller) return;
  state.controller = controller;

  const url = window.location.hash.slice(1);
  if (!url) {
    showFatalError('No Stream URL', 'Please provide a stream URL in the hash fragment.');
    return;
  }
  const type = detectMediaType(url);
  if (!type) {
    showFatalError('Unsupported video URL', `Supported formats: ${SUPPORTED_MEDIA}.`);
    return;
  }

  const [settings, historyPositionSeconds] = await Promise.all([
    loadSettings(),
    getResumePosition(url),
  ]);

  const video = playStream(controller, url, type);
  if (!video) return;
  state.video = video;
  const speed = new PlaybackSpeed(video);
  if (isManifestType(type)) applyPreferredQuality(video, settings.preferredQuality);

  video.addEventListener('loadedmetadata', () => {
    state.mediaStreamType = controller.getAttribute('mediastreamtype');
    applySettings(settings, speed);
    if (isLive()) applyLiveBuffer(video, settings.liveBufferWhilePausedMinutes);
  });

  const restoreWatchHistory = () => {
    const shouldResumeFromHistory =
      historyPositionSeconds > 0 &&
      !isLive() &&
      video.duration > 0 &&
      historyPositionSeconds < video.duration - 10;
    if (!shouldResumeFromHistory) return;

    state.resumePositionSeconds = historyPositionSeconds;
    if (video.readyState >= 3) {
      void resumeFromWatchHistory(historyPositionSeconds, settings);
    } else {
      video.addEventListener(
        'playing',
        () => {
          // A manual seek during loading takes priority over watch history.
          if (state.resumePositionSeconds !== historyPositionSeconds) return;
          void resumeFromWatchHistory(historyPositionSeconds, settings);
        },
        { once: true },
      );
    }
  };
  // Decoder recovery can load metadata again at the current playback position.
  video.addEventListener('loadedmetadata', restoreWatchHistory, { once: true });

  setupLiveTimeDisplay(video);
  setupPlayerStats(controller, video, type);
  trackPlaybackResumePosition(video);
  setupPlaybackPersistence(video, speed);
  void setupReviewPrompt(video);
  const tools = setupPlaybackTools(controller, video, speed, settings);
  setupKeyboard(controller, video, speed, tools);
  setupPlayerGestures(controller, speed);
  video.focus();
}

void init();
