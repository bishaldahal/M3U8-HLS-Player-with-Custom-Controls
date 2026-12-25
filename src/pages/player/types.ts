import type { ActionIconName } from '../../lib/action-icon';

export type ToolMessage = 'info' | 'success' | 'warning' | 'error';
export type Notify = (message: string, icon: ActionIconName, kind?: ToolMessage) => void;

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

/** Subset of the hls.js error payload. */
export interface HlsError {
  type?: string;
  details?: string;
  url?: string;
  response?: { code?: number };
  frag?: { start: number; url?: string };
}

interface HlsLevel {
  videoRange?: string;
  videoCodec?: string;
  audioCodec?: string;
  bitrate?: number;
  frameRate?: number;
}

interface DashRepresentation {
  codecs: string | null;
  bandwidth: number;
  frameRate?: number;
}

/** Subset of the hls.js / dash.js instance APIs exposed by `<hls-video>` / `<dash-video>`. */
export interface EngineApi {
  on?(event: string, listener: Listener): void;
  once?(event: string, listener: Listener): void;
  off?(event: string, listener: Listener): void;
  setProtectionData?(data: Record<string, unknown>): void;
  attachSource?(url: string): void;
  /** dash.js */
  isDynamic?(): boolean;
  getCurrentRepresentationForType?(type: 'video' | 'audio'): DashRepresentation | null;
  getAverageThroughput?(type: 'video'): number;
  getCurrentLiveLatency?(): number;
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
  readonly levels?: readonly HlsLevel[];
  readonly currentLevel?: number;
  readonly bandwidthEstimate?: number;
  readonly latency?: number;
  readonly loadingEnabled?: boolean;
  loadSource?(url: string): void;
  startLoad?(position?: number): void;
  recoverMediaError?(): void;
  config?: HlsConfig;
}

export interface VideoRenditions extends ArrayLike<{ height?: number; bitrate?: number }> {
  selectedIndex: number;
  addEventListener?: EventTarget['addEventListener'];
}

export type StreamVideoElement = HTMLVideoElement & {
  api?: EngineApi;
  nativeEl?: HTMLVideoElement;
  audioTracks?: EventTarget;
  videoRenditions?: VideoRenditions;
};
