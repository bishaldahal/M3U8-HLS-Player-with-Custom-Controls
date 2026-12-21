export type StreamType = 'hls' | 'dash';

export const TITLE_PARAM = 'extTitle';

export function detectStreamType(url: string | null | undefined): StreamType | null {
  if (!url) return null;
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith('.m3u8')) return 'hls';
    if (pathname.endsWith('.mpd')) return 'dash';
    return null;
  } catch {
    return null;
  }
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
