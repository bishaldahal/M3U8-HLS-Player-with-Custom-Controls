<p align="center">
  <img src="public/icons/icon.svg" width="76" height="76" alt="">
</p>

<h1 align="center">Video and M3U8 Player for Chrome, Edge and Firefox</h1>

<p align="center">
  Play videos from websites with your own keyboard shortcuts, playback speed and watch history.<br>
  Open <strong>MP4 and WebM files</strong> by URL or watch live and on-demand <strong>HLS (.m3u8)</strong> and <strong>MPEG-DASH (.mpd)</strong> streams.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/gcefmpmkobjndjglciibnendclkahgma?utm_source=github-readme"><img src="https://img.shields.io/badge/Chrome-Web_Store-1967D2?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install from the Chrome Web Store"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/m3u8hls-player-with-cust/bmlnobfgkikeejhbbdlhjinbmdcfgaef?utm_source=github-readme"><img src="https://img.shields.io/badge/Edge-Add--ons-007874?style=for-the-badge" alt="Install from Microsoft Edge Add-ons"></a>
  <a href="https://addons.mozilla.org/en-US/firefox/addon/m3u8-hls-player-with-shortcuts/?utm_source=github-readme"><img src="https://img.shields.io/badge/Firefox-Add--ons-C44513?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Install from Firefox Add-ons"></a>
</p>

<p align="center">
  <a href="https://extension.bishalbabudahal.com.np/">Player website</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#player-tutorial"><strong>Video tutorial</strong></a> ·
  <a href="docs/screenshots.md">Screenshots</a> ·
  <a href="#supported-video-formats">Formats</a> ·
  <a href="#playback-tools">Playback tools</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#troubleshooting">Troubleshooting</a> ·
  <a href="#install-from-source">Build from source</a>
</p>

<p align="center">
  <a href="docs/media/promo.mp4"><img src="docs/media/promo.gif" width="100%" alt="Giant keys control a video: hold Space for 2x speed, skip ahead, loop a scene, go frame by frame, watch in Picture-in-Picture and go full screen."></a>
</p>

<p align="center">
  <a href="docs/media/promo.mp4"><strong>▶ Watch with sound</strong></a> · 31 seconds
</p>

## Quick start

Install the extension for [Google Chrome](https://chromewebstore.google.com/detail/gcefmpmkobjndjglciibnendclkahgma?utm_source=github-readme), [Microsoft Edge](https://microsoftedge.microsoft.com/addons/detail/m3u8hls-player-with-cust/bmlnobfgkikeejhbbdlhjinbmdcfgaef?utm_source=github-readme) or [Firefox](https://addons.mozilla.org/en-US/firefox/addon/m3u8-hls-player-with-shortcuts/?utm_source=github-readme).

### How to play a video from a website

1. Start the video on the website.
2. Open the [video player extension](docs/screenshots.md#open-a-stream) from your browser toolbar.
3. Under **On this page**, select a detected video to open it in a new tab.

Try holding `Space` for 2x speed or pressing `p` for Picture-in-Picture. To copy an MP4 link or M3U8 playlist URL, select **Copy video URL** beside the entry.

### How to play an MP4 or WebM URL

Open the extension, paste the direct video link and select **Play**. This also works with M4V, MOV and OGV files when your browser supports their codecs.

Only have the webpage address? [Find the video URL on the page](https://extension.bishalbabudahal.com.np/guides/find-video-url) first.

### How to play an M3U8 or MPD link in your browser

Paste the HLS playlist URL (`.m3u8`) or MPEG-DASH manifest URL (`.mpd`) into the address bar and press `Enter`. The extension opens the player automatically.

You can also open the extension from the toolbar, paste a URL and select **Play**. Try this sample HLS stream.

```text
https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8
```

If the same video has several links, [compare the master playlist and a single resolution](https://extension.bishalbabudahal.com.np/guides/how-to-choose-the-right-m3u8-link) to see which one offers audio tracks and a quality menu.

The demo, screenshots and tutorial video use the Mux test stream of [Big Buck Bunny](https://peach.blender.org/about/), © 2008 Blender Foundation / [www.bigbuckbunny.org](https://www.bigbuckbunny.org/), licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

The promo video uses edited clips from [WING IT!](https://studio.blender.org/projects/wing-it/), © Blender Foundation, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Player tutorial

**[Download the video tutorial for playback controls and settings](docs/media/player-walkthrough.mp4?raw=true)** · 2:56 · MP4 · 9 MB · Music and on-screen instructions · Works muted

Try it with the [demo stream](#how-to-play-an-m3u8-or-mpd-link-in-your-browser). Hold `Space` for 2x speed, [check the actual resolution](#stats-for-nerds) at **0:33**, then [loop two seconds](docs/screenshots.md#follow-the-loop-example) at **1:32**. [Browse all 13 chapters](docs/screenshots.md#step-by-step-guide).

| Start | In the full video                                                                                                                                                                                              |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00  | [Open a stream](docs/screenshots.md#open-a-stream) and use the [player controls](docs/screenshots.md#player-controls)                                                                                          |
| 0:23  | [Choose video quality](docs/screenshots.md#video-quality) or save a preferred resolution                                                                                                                       |
| 0:33  | [Open Stats for nerds](docs/screenshots.md#stats-for-nerds) to check resolution, buffer and dropped frames                                                                                                     |
| 0:44  | [Speed and gestures](docs/screenshots.md#speed-and-gestures), [shortcuts](docs/screenshots.md#keyboard-shortcuts), [history](docs/screenshots.md#watch-history) and [subtitles](docs/screenshots.md#subtitles) |
| 1:32  | [Loop a scene or set a timer](docs/screenshots.md#playback-tools), [adjust the picture](docs/screenshots.md#video-layout) and [save a frame](docs/screenshots.md#advanced-playback)                            |
| 2:23  | [Set playback defaults](docs/screenshots.md#settings), then [configure detection, headers and Widevine](docs/screenshots.md#advanced-setup)                                                                    |

## Supported video formats

| Format                                           | What to open                                                               |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| MP4, WebM, M4V, MOV and OGV                      | Select a detected video on a website or paste its direct HTTP or HTTPS URL |
| HLS (HTTP Live Streaming)                        | An `.m3u8` playlist URL for live or on-demand video                        |
| MPEG-DASH (Dynamic Adaptive Streaming over HTTP) | An `.mpd` manifest URL for live or on-demand video                         |

Clicking a regular video file link still uses your browser’s default player or download settings. To use the extension’s controls, paste the link into the toolbar popup.

### How to change HLS or DASH video quality

Open the [quality menu](docs/screenshots.md#video-quality) to choose a resolution for the current stream. **Auto** adjusts quality as your connection changes.

For new streams, go to **Settings → Playback → Preferred video quality**. Choose Auto, Highest, Lowest or a resolution from 360p to 1440p. If you prefer 1440p and a stream tops out at 1080p, the player uses Auto for that stream and keeps your 1440p preference.

## Stats for nerds

**Is the stream actually playing at 1080p?** Select the bar chart to check **Resolution**. For the demo at 1080p, it reads `1920 × 1080` even in a smaller browser window. **Viewport** shows the size of the player.

**Quality** shows your selection. After a switch, the player may finish playing buffered segments at the previous resolution.

![Stats for nerds showing a 1920 × 1080 HLS stream, dropped frames, estimated bandwidth and buffered time](docs/screenshots/playback-stats.webp)

Each chart shows up to 30 readings, newest on the right. **Copy stats** copies the readings without the stream URL. Include them when [reporting a playback issue](SUPPORT.md).

## Playback tools

Press `t` or select the wrench to open **Playback tools**. The timeline stays visible while you adjust the picture or set a loop.

![Playback tools in dark mode with a loop from 0:45 to 1:50 marked on the Big Buck Bunny timeline](docs/screenshots/playback-tools.webp)

| What you want to do                                                         | How it works                                                                                                                                                                                                       |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jump to a timestamp                                                         | Press `g`, enter `mm:ss` or `hh:mm:ss` and choose **Go**.                                                                                                                                                          |
| [Loop a scene with A–B repeat](docs/screenshots.md#follow-the-loop-example) | Press `[` at the start and `]` at the end. Press `\` to clear. Whole-video repeat and A–B repeat are mutually exclusive.                                                                                           |
| Inspect a frame                                                             | Step 1–120 frames per press. Auto estimates timing from recent frames. Set an FPS override from 1 to 240, including fractional rates. Both settings are saved. Timing may be approximate for variable frame rates. |
| Change the picture                                                          | Press `v` to cycle Fit, Fill, Stretch, Crop and Original. **Video layout** also offers crop ratios, rotation, zoom and pan.                                                                                        |
| Capture a still                                                             | **Save frame** downloads the original frame as a PNG when the browser permits capture.                                                                                                                             |
| Pause later                                                                 | Set a sleep timer for 1–1440 minutes, even when a video is repeating.                                                                                                                                              |

**Watching a lecture?** Enable **Skip silence** on a supported on-demand video with accessible, unmuted audio. After half a second of quiet, playback speeds up to 4x. It returns to your selected speed when sound resumes. Replaying a known gap skips ahead to just before the sound returns.

**Watching live?** Press `Home` or `0` to rewind to the earliest available footage. Jump times are relative to that point. If the live window moves past A, the loop clears. You can keep buffering while paused and switch quality on live DASH without discarding buffered footage.

## Keyboard shortcuts

Press `?` to see your current shortcuts. Select **Customize** to [add, move or reset a shortcut](https://extension.bishalbabudahal.com.np/docs#keyboard-shortcuts) in Settings.

![Dark keyboard shortcut guide showing playback controls, A–B loop keys and navigation shortcuts](docs/screenshots/keyboard-shortcuts.webp)

<details>
<summary><strong>View default keyboard shortcuts</strong></summary>

| Action                                | Default keys                                     |
| ------------------------------------- | ------------------------------------------------ |
| Play or pause · temporary 2x speed    | Tap `Space` or `k` · hold `Space`                |
| Jump to a time · open playback tools  | `g` for `mm:ss` or `hh:mm:ss` · `t`              |
| Seek back or forward                  | `←` / `→` by 10 seconds · `j` / `l` by 5 seconds |
| Seek by percentage · start or end     | `0`–`9` for 0–90% · `Home` / `End`               |
| Previous or next frame                | `,` / `.`                                        |
| Set loop start, end or clear          | `[` / `]` / `\`                                  |
| Adjust speed from 0.1x to 10x         | `<` / `>` by 0.1 · `-` / `+` by 0.5              |
| Volume · mute                         | `↓` / `↑` by 10% · `m`                           |
| Cycle sizing · fullscreen · subtitles | `v` · `f` · `c`                                  |
| Enter or exit Picture-in-Picture      | `p` / `Shift` + `p`                              |

</details>

Customize subtitle size, font, color, background and edge style in **Settings → Subtitles**.

**Mouse and touch controls** — Hold the left mouse button or a finger on the video for 2x speed. Pull down and release to lock it. Repeat to restore your previous speed. On touchscreens, double-tap either side to seek 10 seconds or the center to toggle fullscreen.

## Troubleshooting

### Why doesn’t the extension detect a video on a website?

Check that **Detect videos and streams on pages** is on, reload the page and start playback. In a private window, [allow the extension to run there](#history-and-privacy) first.

Detection depends on how the site loads the video. Some sites fetch individual segments or use URLs without a supported file extension. These may never appear under **On this page**. If you have a direct [video or playlist URL](#supported-video-formats), paste it into the extension instead.

### Playback errors

<details>
<summary><strong>Why does my browser download an M3U8 file instead of playing it?</strong></summary>

An HLS playlist tells the player where to fetch the video segments. If your browser saves the playlist, open the extension from the toolbar, paste the original stream URL and select **Play**. If you only have the webpage address, [find the stream URL on the page](#how-to-play-a-video-from-a-website).

</details>

<details>
<summary><strong>What should I do if I see “HLS Playback Error”?</strong></summary>

A temporary network or decoding error can interrupt playback. For eligible failures, the player waits one second and retries once per interruption. If the error persists, reopen the stream from the original page to get a fresh URL. If playback still fails, [check the HLS error and buffer graph](https://extension.bishalbabudahal.com.np/guides/fix-video-buffering-and-hls-errors) and include the error details when [reporting the issue](SUPPORT.md).

</details>

<details>
<summary><strong>Why does a stream return HTTP 403 Forbidden in the player?</strong></summary>

Some sites require request headers such as `Referer` or `Origin`. Start the video on the site and open it from **On this page** so the player can reuse the page’s request headers. You can also configure **Site headers** for a stream host in Settings or from the error screen.

</details>

<details>
<summary><strong>How do I configure Widevine for encrypted DASH streams?</strong></summary>

On Chromium browsers, a key-system error can open a dialog for your provider’s Widevine license URL, optional request headers and a robustness level such as `SW_SECURE_DECODE`. You can remember these values locally per stream host. Playback requires access to the license server.

</details>

## History and privacy

Watch history saves playback positions locally in regular windows. Pin or rename videos to find them later. Turning off **Save watch history** stops saving and automatic resume without deleting existing entries.

<details>
<summary><strong>Private windows and stream detection</strong></summary>

**Detect videos and streams on pages** is on by default. Turn it off in the popup or Settings. For direct files, detection looks for media requests and skips fetch and XHR requests to avoid listing individual segments.

Private playback leaves history off by default. To share regular history, enable **Settings → Watch history → Save history in private/incognito windows**.

To detect streams in private windows, allow the extension in Incognito, InPrivate or Firefox Private Windows, then reload the page and start playback. Detection works independently of history. Firefox private windows support basic detection and skip advanced HLS inspection.

</details>

See the [privacy policy](PRIVACY.md) for details about stored settings, URLs and request headers.

## Install from source

Use Node.js 22.22.1 or later on the 22.x line, 24.x, or 26+.

```bash
git clone https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls.git
cd M3U8-HLS-Player-with-Custom-Controls
npm ci
npm run fetch:vendor
npm run build
```

- **Chrome or Edge** — Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, select **Load unpacked** and choose `dist/chrome`.
- **Firefox** — Open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on** and choose `dist/firefox/manifest.json`.

<details>
<summary><strong>Development commands</strong></summary>

| Command                                          | Purpose                                       |
| ------------------------------------------------ | --------------------------------------------- |
| `npm run build:chrome` / `npm run build:firefox` | Build one target                              |
| `npm run start:chrome` / `npm run start:firefox` | Launch with the extension loaded              |
| `npm run start:android`                          | Run in Firefox for Android over ADB           |
| `npm test` / `npm run test:watch`                | Run the Vitest suite                          |
| `npm run lint` / `npm run typecheck`             | Check lint and types                          |
| `npm run format`                                 | Format with Prettier                          |
| `npm run zip`                                    | Package extensions and source in `artifacts/` |

</details>

[Build guide](docs/building.md) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a security issue](SECURITY.md)

Built with [hls.js](https://github.com/video-dev/hls.js), [dash.js](https://github.com/Dash-Industry-Forum/dash.js) and [Media Chrome](https://github.com/muxinc/media-chrome).

[![Latest release](https://img.shields.io/github/v/release/bishaldahal/M3U8-HLS-Player-with-Custom-Controls)](https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls/releases)
[![CI](https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls/actions/workflows/ci.yml/badge.svg)](https://github.com/bishaldahal/M3U8-HLS-Player-with-Custom-Controls/actions/workflows/ci.yml)
