export const SPEED_HOLD_MS = 450;

const RATES = { pointer: 2, locked: 2, space: 2, silence: 4 };
type Override = keyof typeof RATES;

/** Temporary speeds never replace the user's preference. A manual hold takes
 * priority over silence detection, and only its owner can end it. */
export class PlaybackSpeed {
  private override?: { source: Override; previous: number };

  constructor(private readonly video: Pick<HTMLVideoElement, 'playbackRate'>) {}

  get selected() {
    return this.override?.previous ?? this.video.playbackRate;
  }

  get locked() {
    return this.override?.source === 'locked';
  }

  get boosted() {
    return !!this.override && this.override.source !== 'silence';
  }

  applyPreference(rate: number) {
    if (this.override && this.boosted) {
      this.override.previous = rate;
      return;
    }
    this.override = undefined;
    this.video.playbackRate = rate;
  }

  begin(source: Exclude<Override, 'locked'>) {
    if (this.boosted) return false;
    if (source === 'silence' && this.video.playbackRate >= RATES.silence) return false;
    this.override = { source, previous: this.selected };
    this.video.playbackRate = RATES[source];
    return true;
  }

  lockPointer() {
    if (this.override?.source === 'pointer') this.override.source = 'locked';
  }

  end(owner?: Override) {
    if (!this.override || (owner && this.override.source !== owner)) return false;
    const { source, previous } = this.override;
    this.override = undefined;
    if (this.video.playbackRate === RATES[source]) this.video.playbackRate = previous;
    return true;
  }
}
