# M3U8/HLS/DASH Player with Custom Controls

[![CI](https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls/actions/workflows/ci.yml/badge.svg)](https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/bishaldahal/M3U8-HLS-Player-with-Custom-Controls)](https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls/releases)

A browser extension that plays **M3U8/HLS** and **MPD/DASH** streams directly in the browser, with keyboard shortcuts, Picture-in-Picture, frame stepping, subtitles, watch history and resume.

[![Chrome Web Store](https://img.shields.io/badge/Chrome-Web_Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/gcefmpmkobjndjglciibnendclkahgma?utm_source=github-readme)
[![Microsoft Edge](https://img.shields.io/badge/Edge-Add--ons-0078D4?style=for-the-badge&logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/m3u8hls-player-with-cust/bmlnobfgkikeejhbbdlhjinbmdcfgaef?utm_source=github-readme)
[![Firefox](https://img.shields.io/badge/Firefox-Add--ons-FF7139?style=for-the-badge&logo=firefox&logoColor=white)](https://addons.mozilla.org/en-US/firefox/addon/m3u8-hls-player-with-shortcuts?utm_source=github-readme)

## Features

- Plays `.m3u8` (HLS via [hls.js](https://github.com/video-dev/hls.js)) and `.mpd` (DASH via [dash.js](https://github.com/Dash-Industry-Forum/dash.js)) links, including live streams
- Opens stream links automatically when you click or navigate to them
- Detects direct MP4, WebM, M4V, MOV and OGV files requested as media by a page. Paste a direct HTTP(S) file URL in the popup to play it manually. Playback depends on the browser's container and codec support. Regular video links still open normally. Detection skips file requests made with fetch or XHR to avoid listing individual stream segments.
- Optional stream detection: lists the streams a page plays in the toolbar popup and opens them with the headers that page used
- Per-host site headers (`Referer`, `Origin`, cookies...) for streams that only play on their own site
- Live streams keep buffering while paused (configurable) and resume where you left off
- Press `0` or `Home` to rewind a live stream to the earliest available footage, including buffered video
- Choose **Settings → Playback → Preferred video quality** for new HLS and DASH streams. Auto adapts to bandwidth. Choose Highest, Lowest, or a resolution from 360p to 1440p for a fixed quality. If the target is missing, the player uses Auto for that stream. Manual changes apply only to the current player.
- Switch quality while catching up on a live DASH stream without discarding buffered footage
- Controls built on [media-chrome](https://github.com/muxinc/media-chrome), with customizable shortcuts in **Settings → Keyboard Shortcuts**
- Double-tap left or right to seek 10 seconds backward or forward, or double-tap the center to toggle fullscreen
- Picture-in-Picture, frame-by-frame navigation, playback speed from 0.1× to 10×
- Choose a playback speed from the player menu on desktop or mobile
- Select the bar chart button to open **Stats for nerds**. Compare the selected quality with the video actually playing, check dropped frames, and track estimated bandwidth and buffered time. Each chart shows up to 30 readings, with the newest on the right. **Copy stats** copies the current readings without the stream URL.
- Hold Space during playback for temporary 2× speed. Tap Space to play or pause. You can also hold with a finger or the left mouse button. Pull down and release to lock 2×. Repeat to restore your previous speed.
- Subtitle styling: size, color, background, font and edge style
- Watch history with resume, pinning and renaming (on by default in regular windows, off in private windows)
- Widevine license configuration for DASH DRM on Chromium browsers

## Playback tools

Select the wrench button or press `t`. Most tools apply to the current tab.

- **Step through frames.** Use `,` and `.` to step backward and forward. Set 1–120 frames per press and an optional FPS override (1–240, including fractional rates). Both settings are remembered. Auto uses recent frame timestamps and estimates unseen frames, so variable-rate seeking can be approximate.
- **Jump and repeat.** Press `g` to enter `mm:ss` or `hh:mm:ss`. Live times start at the earliest playable point. Set A with `[`, set B with `]`, and clear the loop with `\`. If A expires on a live stream the loop clears. Whole-video repeat and A–B repeat are mutually exclusive.
- **Adjust the picture.** Press `v` to cycle through Fit, Fill, Stretch, Crop and Original size. Choose a crop ratio under **Video layout**. Rotate, zoom and pan without moving the controls. **Save frame** downloads the original frame as a PNG when the browser permits capture.
- **Set a sleep timer** to pause playback after 1–1440 minutes, even when repeating.
- **Skip silence** speeds up quiet gaps at 4× after half a second and restores your speed when sound returns. Replaying a known gap skips ahead to just before speech resumes. This optional feature needs an unmuted, accessible audio track on a supported on-demand video.

## Keyboard shortcuts

| Key         | Action                | Key       | Action                      |
| ----------- | --------------------- | --------- | --------------------------- |
| `Space`/`k` | Play / pause          | `f`       | Toggle fullscreen           |
| `←` / `→`   | Seek −/+ 10 s         | `j` / `l` | Seek −/+ 5 s                |
| `↓` / `↑`   | Volume −/+ 10 %       | `m`       | Toggle mute                 |
| `<` / `>`   | Speed −/+ 0.1         | `-` / `+` | Speed −/+ 0.5               |
| `,` / `.`   | Previous / next frame | `0`–`9`   | Seek to 0–90 %              |
| `Home`      | Seek to start         | `End`     | Seek to end                 |
| `p` / `P`   | Enter / exit PiP      | `?`       | Toggle the shortcuts dialog |
| `v`         | Cycle video sizing    | `t`       | Toggle playback tools       |
| `c`         | Toggle subtitles      | `Esc`     | Close the shortcuts dialog  |

## Streams that only play on their own site

Some hosts answer with **403 Forbidden** unless the request looks like it came from their own page.

- **Detect streams on pages** is on by default and can be turned off in the popup or Settings. Start the video on a site, then open the popup and pick its stream from **On this page**. The player sends the same headers the page did, from its own tab only, and forgets them when that tab closes.
- **Site headers**: in Settings, or from the **Site headers** button on a player error, save headers for a stream host. They are sent with every request the player makes to that host.

Nothing captured or saved here leaves your browser. See [PRIVACY.md](PRIVACY.md).

## History and private windows

Watch history is on by default in regular windows. **Settings → Watch History → Save history in private/incognito windows** is unchecked by default, so private playback does not save history or resume positions. Check that box to opt into shared history in private windows. The main watch-history switch disables saving everywhere. Existing saved preferences are preserved on upgrade, and disabling history does not delete earlier entries.

For private-window detection, enable **Allow in incognito / InPrivate** (Chrome / Edge) or **Run in Private Windows** (Firefox) in the browser's extension settings, then reload the page and start playback. Detection is independent of history and works even when history is off. Detected streams open in the same private window. Advanced HLS inspection is skipped in Firefox private windows; basic HLS/DASH detection remains available.

## DASH DRM (Chromium)

If an encrypted `.mpd` stream fails with a key-system error, the player shows a dialog where you can enter:

- a Widevine license URL
- optional request headers, such as `Authorization: Bearer <token>`
- an optional robustness level, such as `SW_SECURE_DECODE`

You can remember these values per stream host. They are stored locally in your browser and never sent anywhere except the license server you configure. See [PRIVACY.md](PRIVACY.md).

## Install from source

You need Node.js 22.22.1 or later on the 22.x line, 24.x, or 26+ ([.nvmrc](.nvmrc)).

```bash
git clone https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls.git
cd M3U8-HLS-Player-with-Custom-Controls
npm ci
npm run fetch:vendor   # downloads pinned, hash-verified player libraries
npm run build          # outputs dist/chrome and dist/firefox
```

Then load the unpacked build:

- **Chrome / Edge**: open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select `dist/chrome`
- **Firefox**: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select `dist/firefox/manifest.json`

Read [docs/building.md](docs/building.md) for the details of the build pipeline.

## Development

| Command                                  | Description                                       |
| ---------------------------------------- | ------------------------------------------------- |
| `npm run build`                          | Build both targets into `dist/`                   |
| `npm run build:chrome` / `build:firefox` | Build one target                                  |
| `npm run start:chrome` / `start:firefox` | Launch a browser with the build loaded (web-ext)  |
| `npm run start:android`                  | Run the build in Firefox for Android over adb     |
| `npm test` / `npm run test:watch`        | Run the unit tests (Vitest)                       |
| `npm run lint` / `npm run typecheck`     | ESLint and TypeScript checks                      |
| `npm run format`                         | Format with Prettier                              |
| `npm run zip`                            | Package `dist/` and the sources into `artifacts/` |

[docs/architecture.md](docs/architecture.md) describes how the code is organized.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) first. To report a security problem, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Acknowledgements

Built on [hls.js](https://github.com/video-dev/hls.js), [dash.js](https://github.com/Dash-Industry-Forum/dash.js), [media-chrome](https://github.com/muxinc/media-chrome) and their companion custom elements.
