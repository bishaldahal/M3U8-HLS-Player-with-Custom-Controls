export type Listener = (...args: unknown[]) => void;

/** Subset of the hls.js / dash.js instance APIs exposed by `<hls-video>` / `<dash-video>`. */
export interface EngineApi {
  on?(event: string, listener: Listener): void;
  once?(event: string, listener: Listener): void;
  off?(event: string, listener: Listener): void;
  setProtectionData?(data: Record<string, unknown>): void;
  attachSource?(url: string): void;
  /** dash.js */
  isDynamic?(): boolean;
  getTargetLiveDelay?(): number;
  getDvrWindow?(): { start?: number; end: number } | null;
  setRepresentationForTypeById?(
    mediaType: string,
    representationId: string,
    forceReplaceBuffer?: boolean,
  ): void;
  updateSettings?(settings: Record<string, unknown>): void;
  latestLevelDetails?: { type?: string | null } | null;
  /** hls.js (mutable, read on every buffer tick) */
  config?: Record<string, unknown>;
}

export type StreamVideoElement = HTMLVideoElement & {
  api?: EngineApi;
  nativeEl?: HTMLVideoElement;
};
