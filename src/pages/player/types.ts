export type Listener = (...args: unknown[]) => void;

export type HlsLoadPolicyName = 'manifestLoadPolicy' | 'playlistLoadPolicy' | 'fragLoadPolicy';

interface HlsLoadPolicy {
  default: Record<string, unknown>;
}

type HlsConfig = Partial<Record<HlsLoadPolicyName, HlsLoadPolicy>> & {
  maxBufferLength?: number;
  maxMaxBufferLength?: number;
  maxBufferSize?: number;
};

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
  /** hls.js */
  readonly levels?: readonly unknown[];
  readonly loadingEnabled?: boolean;
  loadSource?(url: string): void;
  startLoad?(position?: number): void;
  recoverMediaError?(): void;
  config?: HlsConfig;
}

export type StreamVideoElement = HTMLVideoElement & {
  api?: EngineApi;
  nativeEl?: HTMLVideoElement;
};
