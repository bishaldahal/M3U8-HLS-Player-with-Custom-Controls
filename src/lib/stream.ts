export type StreamType = 'hls' | 'dash';

const VIDEO_EXTENSIONS = ['mp4', 'webm', 'm4v', 'mov', 'ogv'] as const;
export type MediaType = StreamType | (typeof VIDEO_EXTENSIONS)[number];
export const SUPPORTED_MEDIA = [
  'HLS',
  'DASH',
  ...VIDEO_EXTENSIONS.map((ext) => ext.toUpperCase()),
].join(', ');

export const TITLE_PARAM = 'extTitle';

export function isManifestType(type: MediaType): type is StreamType {
  return type === 'hls' || type === 'dash';
}

function manifestType(path: string): StreamType | null {
  if (path.endsWith('.m3u8')) return 'hls';
  if (path.endsWith('.mpd')) return 'dash';
  return null;
}

/** Link interception and XHR detection only handle manifests. */
export function detectStreamType(url: string | null | undefined): StreamType | null {
  if (!url) return null;
  const parsed = safeUrlParse(url);
  return parsed ? manifestType(parsed.pathname.toLowerCase()) : null;
}

/** The popup accepts web links only. The player also accepts local manifests. */
export function detectMediaType(url: string, { webOnly = false } = {}): MediaType | null {
  const parsed = safeUrlParse(url);
  if (!parsed) return null;
  const path = parsed.pathname.toLowerCase();
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return webOnly ? null : manifestType(path);
  }
  return manifestType(path) ?? VIDEO_EXTENSIONS.find((ext) => path.endsWith('.' + ext)) ?? null;
}

/** Splits the optional `extTitle` query param off a stream URL. */
export function parseStreamUrl(url: string): { streamUrl: string; title: string | null } {
  const parsed = new URL(url);
  const title = parsed.searchParams.get(TITLE_PARAM);
  if (title === null) return { streamUrl: parsed.href, title };

  // Editing searchParams would also re-encode unrelated fields in signed links.
  const fields = parsed.search
    .slice(1)
    .split('&')
    .filter((field) => {
      return !new URLSearchParams('&' + field).has(TITLE_PARAM);
    });
  parsed.search = fields.length ? '?' + fields.join('&') : '';
  return { streamUrl: parsed.href, title };
}

/** Stable key for history lookups (ignores `extTitle`). */
export function getUrlKey(url: string): string {
  try {
    // Keep the original history identity independent of the URL used for playback.
    const parsed = new URL(url);
    parsed.searchParams.delete(TITLE_PARAM);
    return parsed.href;
  } catch {
    return url;
  }
}

export function safeUrlParse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export function streamName(url: string): string {
  const { pathname } = new URL(url);
  const filename = pathname.split('/').pop() || pathname;
  try {
    return decodeURIComponent(filename);
  } catch {
    return filename;
  }
}
