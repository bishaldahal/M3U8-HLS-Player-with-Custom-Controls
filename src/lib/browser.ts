// Firefox exposes the promise-based `browser` namespace; Chromium MV3 `chrome` is promise-based too.
export const ext: typeof chrome =
  (globalThis as unknown as { browser?: typeof chrome }).browser ?? globalThis.chrome;

export function isChromiumBrowser(userAgent = navigator.userAgent): boolean {
  return /(Chrome|Chromium|Edg|OPR|Brave)/i.test(userAgent) && !/Firefox/i.test(userAgent);
}

const CHROME_ID = 'gcefmpmkobjndjglciibnendclkahgma';
const EDGE_ID = 'bmlnobfgkikeejhbbdlhjinbmdcfgaef';

const REVIEW_LINKS = {
  firefox: {
    store: 'Firefox Add-ons',
    url: 'https://addons.mozilla.org/firefox/addon/m3u8-hls-player-with-shortcuts/reviews/',
  },
  edge: {
    store: 'Microsoft Edge Add-ons',
    url: `https://microsoftedge.microsoft.com/addons/detail/m3u8hls-player-with-cust/${EDGE_ID}`,
  },
  chrome: {
    store: 'Chrome Web Store',
    url: `https://chromewebstore.google.com/detail/m3u8hlsdash-player-custom/${CHROME_ID}/reviews`,
  },
} as const;

export function reviewDestination(id: string, userAgent: string) {
  if (/Firefox\//i.test(userAgent)) return REVIEW_LINKS.firefox;

  // Edge can install either Chromium build. Prefer its store ID over the user agent.
  if (id === CHROME_ID) return REVIEW_LINKS.chrome;
  if (id === EDGE_ID) return REVIEW_LINKS.edge;

  if (/EdgA?\//i.test(userAgent)) return REVIEW_LINKS.edge;
  return isChromiumBrowser(userAgent) ? REVIEW_LINKS.chrome : null;
}
