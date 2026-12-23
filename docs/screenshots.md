# Player tutorial and screenshots

[← Back to the README](../README.md) · [Try the demo stream](../README.md#how-to-play-an-m3u8-or-mpd-link-in-your-browser) · [Preview the tour](../README.md#player-tutorial)

**[Download the full player and settings tour](media/player-walkthrough.mp4?raw=true)** · 2:56 · MP4 · 9 MB · Music and on-screen instructions · Works muted

## Step-by-step guide

Choose a chapter in your video player or use the times below. Select a topic to jump to the corresponding screenshots.

| Start | Chapter                                   | Follow along                                                        |
| ----- | ----------------------------------------- | ------------------------------------------------------------------- |
| 0:00  | [Open a stream](#open-a-stream)           | Try 2x speed, then choose a detected video or paste a link at 0:05. |
| 0:12  | [Player controls](#player-controls)       | Seek, mute, use Picture-in-Picture or go fullscreen.                |
| 0:23  | [Video quality](#video-quality)           | Switch quality and save a preferred resolution.                     |
| 0:33  | [Stats for nerds](#stats-for-nerds)       | Check the actual resolution, buffer and dropped frames.             |
| 0:44  | [Speed and gestures](#speed-and-gestures) | Hold Space for 2x, lock the speed or double-tap to seek.            |
| 0:59  | [Keyboard shortcuts](#keyboard-shortcuts) | Find a key and add a second shortcut.                               |
| 1:09  | [Watch history](#watch-history)           | Search, pin, rename, resume or delete a video.                      |
| 1:22  | [Subtitles](#subtitles)                   | Set caption defaults, then preview the styling.                     |
| 1:32  | [Playback tools](#playback-tools)         | Jump to a time, repeat a scene or set a timer.                      |
| 1:58  | [Video layout](#video-layout)             | Resize, rotate, crop, zoom and pan.                                 |
| 2:07  | [Advanced playback](#advanced-playback)   | Step through frames, save a PNG and skip silence.                   |
| 2:23  | [Settings](#settings)                     | Choose volume, speed, live buffering, theme and privacy.            |
| 2:37  | [Advanced setup](#advanced-setup)         | Review detection, site headers and Widevine settings.               |

The tour uses the built extension pages in Edge Guest with sample detection and history data. The mobile screenshots use touch emulation. Select a screenshot to open it at full resolution.

## Open a stream

<p align="center">
  <a href="screenshots/toolbar-popup.jpg?raw=true"><img src="screenshots/toolbar-popup.jpg" width="380" alt="Toolbar popup with a URL field, a detected HLS stream, a recent video and subtitle controls"></a>
</p>

Paste a link and select **Play**. If a video is already playing on a site, open the extension and look under **On this page**. Use **Recent videos** to resume a saved video or the sliders icon to open Settings.

## Player controls

[![Player with the timeline and playback controls visible](screenshots/transport.jpg)](screenshots/transport.jpg?raw=true)

Drag the playhead or press `←` and `→` to move ten seconds at a time. Press `Space` to pause or resume and `m` to mute. Use `p` for Picture-in-Picture and `f` for fullscreen.

## Video quality

[![Big Buck Bunny playing with the HLS quality menu open and Auto selected at 1080p](screenshots/hls-player.webp)](screenshots/hls-player.webp?raw=true)

**Auto (1080p)** means the player is adapting to your connection and currently playing at 1080p. Pick a resolution to keep the current stream at that quality.

In **Settings → Playback**, set your preferred quality for new streams. If it’s unavailable, Auto takes over for that stream and your preference stays saved.

## Stats for nerds

[![HLS playback statistics showing 1920 × 1080 video in a 1024 × 576 viewport](screenshots/playback-stats.webp)](screenshots/playback-stats.webp?raw=true)

**Resolution** shows the video being decoded. **Viewport** shows how much space the player has on screen. **Copy stats** copies the readings without the stream URL.

Open the bar chart after switching quality. Buffered segments may still play at the previous resolution. If the buffer keeps running low, try Auto or a lower resolution. [Troubleshoot playback](../README.md#troubleshooting).

## Speed and gestures

| Select a speed                                                                                                                  | Hold Space for 2x                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [![Speed menu with 1x selected and choices from 0.5x to 4x](screenshots/speed-menu.webp)](screenshots/speed-menu.webp?raw=true) | [![Temporary 2x speed indicator above the video](screenshots/speed-boost.webp)](screenshots/speed-boost.webp?raw=true) |

Choose a speed from the control bar. Hold `Space` during playback for a temporary boost and release it to return to the speed you picked.

### Touch controls

Hold a finger on the video, pull down and release to lock 2x speed. Pull down again to restore your previous speed.

| Hold                                                                                                         | Pull down                                                                                                           |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| [![Pull down to lock 2x speed prompt](screenshots/pull.webp)](screenshots/pull.webp?raw=true)                | [![Release to lock 2x speed prompt](screenshots/release.webp)](screenshots/release.webp?raw=true)                   |
| **Release**                                                                                                  | **Unlock**                                                                                                          |
| [![Closed padlock confirming 2x speed is locked](screenshots/locked.webp)](screenshots/locked.webp?raw=true) | [![Open padlock confirming playback returned to 1x](screenshots/unlocked.webp)](screenshots/unlocked.webp?raw=true) |

In portrait mode, the tools open below the video so the picture and timeline stay visible.

<p align="center">
  <a href="screenshots/mobile-tools.webp?raw=true"><img src="screenshots/mobile-tools.webp" alt="Portrait view with playback tools below the video" width="320"></a>
</p>

Double-tap the left or right side to move ten seconds backward or forward. Double-tap the center to toggle fullscreen.

[![Ten-second skip indicator on the right side of the video](screenshots/doubletap.jpg)](screenshots/doubletap.jpg?raw=true)

## Keyboard shortcuts

[![Keyboard shortcut guide showing the keys for playback, loop points and seeking](screenshots/keyboard-shortcuts.webp)](screenshots/keyboard-shortcuts.webp?raw=true)

Press `?` to see your current shortcuts. Select **Customize** to change a binding, or [browse the default keys](../README.md#keyboard-shortcuts).

In **Keyboard shortcuts**, choose **Add shortcut** beside an action and press an unused key. The tutorial adds `y` to **Jump to time** while keeping `g`.

[![Shortcut editor showing keys assigned to playback actions](screenshots/options-shortcuts.webp)](screenshots/options-shortcuts.webp?raw=true)

## Watch history

[![Watch history with private saving off and Big Buck Bunny pinned at 1:30](screenshots/watch-history.jpg)](screenshots/watch-history.jpg?raw=true)

Search by title or URL. Select the pin to keep a video when clearing history, the pencil to rename it or the play button to resume. Private-window history is off by default. [Read about history and privacy](../README.md#history-and-privacy). Use the trash icon to remove a single entry.

## Subtitles

Use the toolbar popup to enable subtitles by default or change their size. Press `c` during playback to toggle captions when a track is available.

[![Subtitle preview and controls for text, background and font](screenshots/options-subtitles.webp)](screenshots/options-subtitles.webp?raw=true)

Use the caption preview to check text size and color. Expand **More Options** to adjust background opacity, font and edge style.

## Playback tools

[![Dark playback tools panel beside the video with A and B markers on the timeline](screenshots/playback-tools.webp)](screenshots/playback-tools.webp?raw=true)

Press `t` to open the panel. Here the player repeats the scene from **0:45 to 1:50**. Press `[` to set the start, `]` to set the end and `\` to clear both markers.

| Jump to a time                                                                                                          | Set a sleep timer                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [![Jump to time field with 01:30 ready to play](screenshots/jump-to-time.webp)](screenshots/jump-to-time.webp?raw=true) | [![Active 30-minute sleep timer with Restart and Cancel controls](screenshots/sleep-timer.webp)](screenshots/sleep-timer.webp?raw=true) |

Press `g` to enter a timestamp. Use the sleep timer to pause after a set number of minutes, even when a loop is active. Select **Repeat whole video** to loop the entire movie.

### Repeat a scene

The gold outline marks the next control. Watch the clock jump back to 01:30 each time the loop restarts.

<details open>
<summary><strong>Set and clear an A–B loop</strong> · 17-second GIF · Show or hide</summary>

![Click the wrench, set A, press Play and set B. The clock jumps back to A twice before the loop is cleared.](media/loop-demo.gif)

</details>

### Follow the loop example

Open the [Big Buck Bunny demo](../README.md#how-to-play-an-m3u8-or-mpd-link-in-your-browser) and pause it. These times refer to the full tour.

| Tutorial | Action                                                             | What to look for                                                            |
| -------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| 1:32     | Press `g`, enter `01:30` and select **Go**.                        | The player jumps to 1 minute, 30 seconds into the movie.                    |
| 1:36     | Click the wrench or press `t`.                                     | [Playback tools](#playback-tools) opens beside the video.                   |
| 1:38     | Click **Set A** or press `[`.                                      | The first marker appears on the timeline.                                   |
| 1:40     | Press Play. About two seconds later, click **Set B** or press `]`. | The scene starts again at A. Watch it repeat without touching the controls. |
| 1:48     | Pause on a frame you like and click **Clear**.                     | Both loop markers disappear. The video stays paused.                        |

## Video layout

[![Video layout with a 4:3 crop, 125% zoom and pan controls](screenshots/video-layout.webp)](screenshots/video-layout.webp?raw=true)

Press `v` to cycle through Fit, Fill, Stretch, Crop and Original. Open **Video layout** to rotate the picture, choose a crop ratio or pan after zooming in. **Reset layout** restores Fit, 100% zoom and the original orientation.

## Advanced playback

[![Frame stepping set to three frames per press with automatic FPS detection](screenshots/frame-stepping.webp)](screenshots/frame-stepping.webp?raw=true)

Pause and open **Frame stepping**. Set **Frames per press** to 1 for fine adjustments. Press `,` to go back or `.` to move forward. At **2:14** in the tour, **Save frame** downloads a PNG when the browser permits capture.

[![Frame stepping with a manual override of 24 FPS](screenshots/customfps.jpg)](screenshots/customfps.jpg?raw=true)

Leave **FPS override** blank to estimate timing automatically. Enter a known rate such as 24 or 29.97 if needed. Timing can be approximate for variable frame rates.

For lectures, open **Sleep timer and silence** and enable **Skip silence**. On supported videos, the player speeds through quiet sections while the audio is unmuted.

## Settings

[![Dark playback settings with volume, speed, preferred video quality and live buffer duration](screenshots/options-playback.webp)](screenshots/options-playback.webp?raw=true)

Set a preferred resolution for new streams. If that resolution is missing, the player uses Auto for that stream and keeps your preference.

[![Light theme showing a default speed of 1.25x, preferred quality of 1080p and a five-minute live buffer](screenshots/light-theme.jpg)](screenshots/light-theme.jpg?raw=true)

Choose **Light** or **Dark** at the top of Settings. In **Playback**, set the live buffer to the number of minutes to keep loading while paused. Set it to zero to stop loading while paused.

Under **Watch history**, choose whether to save progress in regular and private windows.

## Advanced setup

[![Site headers form with fields for a stream host and its request headers](screenshots/site-headers.jpg)](screenshots/site-headers.jpg?raw=true)

In **Settings → Site headers**, choose whether the popup lists videos detected on the page. **Advanced HLS detection** makes an extra playlist request to identify available qualities and tracks. For a stream that requires a specific header, enter the host and only the headers it needs. Keep credentials out of shared screenshots.

### Widevine license settings

[![Widevine dialog with an empty license URL field and optional request headers](screenshots/drm.jpg)](screenshots/drm.jpg?raw=true)

This example shows the setup form for an encrypted DASH stream. The Mux demo plays without a license. Use the license URL and any required headers supplied by your provider. Clear **Remember for this stream host** to avoid saving these details.

---

The screenshots and recordings show the Mux test stream of [Big Buck Bunny](https://peach.blender.org/about/), © 2008 Blender Foundation / [www.bigbuckbunny.org](https://www.bigbuckbunny.org/), licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The walkthrough adds close-ups, on-screen instructions, original music and sound cues. It omits the movie’s audio.

[Back to top](#player-tutorial-and-screenshots) · [Back to the README](../README.md)
