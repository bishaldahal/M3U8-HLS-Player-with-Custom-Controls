import type { PlaybackSpeed } from './playback-speed';
import { seekToPosition } from './seeking';
import { isLive } from './state';
import type { StreamVideoElement } from './types';

const SAMPLE_MS = 40;
const QUIET_RMS = 0.003;
const MIN_QUIET_SECONDS = 0.5;
const SPEECH_MARGIN_SECONDS = 0.2;

export function isQuiet(samples: Float32Array) {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length) < QUIET_RMS;
}

type SilenceAction = 'restore' | 'accelerate' | { seekTo: number };

/** Learn gaps on the first pass. Only seek across a gap after hearing its end. */
export class SilenceDetector {
  private gaps: { start: number; end: number }[] = [];
  private start?: number;
  private lastQuiet = 0;
  private heardAudio = false;

  interrupt() {
    this.start = undefined;
  }

  sample(time: number, quiet: boolean): SilenceAction {
    if (!quiet) {
      this.heardAudio = true;
      if (this.start !== undefined && this.lastQuiet - this.start >= 1) {
        this.gaps.push({ start: this.start, end: this.lastQuiet });
      }
      this.interrupt();
      return 'restore';
    }

    // Inaccessible audio can produce a continuous stream of zeroes.
    if (!this.heardAudio) return 'restore';
    this.start ??= time;
    this.lastQuiet = time;
    if (time - this.start < MIN_QUIET_SECONDS) return 'restore';

    const gap = this.gaps.find(({ start, end }) => time >= start && time < end - MIN_QUIET_SECONDS);
    if (gap) return { seekTo: gap.end - SPEECH_MARGIN_SECONDS };
    return 'accelerate';
  }
}

type CapturableVideo = HTMLVideoElement & { captureStream?: () => MediaStream };

export function setupSilence(
  video: StreamVideoElement,
  speed: PlaybackSpeed,
  notify: (message: string) => void,
) {
  const media: CapturableVideo = video.nativeEl ?? video;
  const toggle = document.querySelector<HTMLInputElement>('#skip-silence')!;
  let stream: MediaStream | undefined;
  let audio: AudioContext | undefined;
  let timer: number;
  let detector: SilenceDetector | undefined;

  function interrupt() {
    detector?.interrupt();
    speed.end('silence');
  }

  function stop() {
    interrupt();
    clearInterval(timer);
    stream?.getTracks().forEach((track) => track.stop());
    void audio?.close();
    stream = undefined;
    audio = undefined;
    detector = undefined;
    toggle.checked = false;
  }

  function start() {
    if (!media.captureStream || media.mediaKeys || isLive()) throw new Error('Audio unavailable');
    // Analyse a copy. Cross-origin restrictions must never mute the source.
    stream = media.captureStream();
    const track = stream.getAudioTracks()[0];
    if (!track) throw new Error('No audio track');

    audio = new AudioContext();
    const analyser = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    detector = new SilenceDetector();

    timer = window.setInterval(() => {
      if (!detector || track.readyState === 'ended') return stop();
      const playing = !media.paused && !media.seeking && media.readyState >= 3;
      if (!playing || media.muted || track.muted || speed.boosted || audio?.state !== 'running') {
        return interrupt();
      }

      analyser.getFloatTimeDomainData(samples);
      const action = detector.sample(media.currentTime, isQuiet(samples));
      if (action === 'restore') speed.end('silence');
      else if (action === 'accelerate') speed.begin('silence');
      else seekToPosition(media, action.seekTo);
    }, SAMPLE_MS);
    const current = audio;
    void audio.resume().catch(() => {
      if (current === audio) unavailable();
    });
  }

  function unavailable() {
    stop();
    notify('Silence skipping needs accessible audio in a supported on-demand video.');
  }

  toggle.onchange = () => {
    if (!toggle.checked) return stop();
    try {
      start();
    } catch {
      unavailable();
    }
  };
  media.addEventListener('pause', interrupt);
  media.addEventListener('seeking', interrupt);
  video.audioTracks?.addEventListener('change', stop);
  window.addEventListener('pagehide', stop);
}
