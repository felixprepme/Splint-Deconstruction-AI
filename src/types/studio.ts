export type NavSection =
  | 'home'
  | 'new-session'
  | 'analysis'
  | 'separation'
  | 'recursive'
  | 'multitrack'
  | 'spectral'
  | 'vocal'
  | 'drum'
  | 'assistant'
  | 'mixer'
  | 'export'
  | 'models'
  | 'settings';

export type TrackCategory =
  | 'original'
  | 'vocals'
  | 'backing_vocals'
  | 'drums'
  | 'kick'
  | 'snare'
  | 'hihat'
  | 'percussion'
  | 'bass'
  | 'guitar'
  | 'piano'
  | 'synth'
  | 'strings'
  | 'brass'
  | 'woodwinds'
  | 'mid'
  | 'side'
  | 'residual'
  | 'other';

export type ProcessingProfile =
  | 'fast_preview'
  | 'balanced'
  | 'high_quality'
  | 'maximum_detail';

export type SeparationOrigin =
  | 'original_import'
  | 'imported_stem'
  | 'neural_separation'
  | 'dsp_mid_side'
  | 'dsp_stft_split'
  | 'dsp_band_preview';

export interface AudioMetadata {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSec: number;
  sampleRate: number;
  bitDepth: number | null;
  channels: number;
  formatLabel: string;
  peakDb: number;
  rmsDb: number;
  crestFactorDb: number;
  dcOffset: number;
  importedAt: string;
}

export interface TimelineMarker {
  id: string;
  label: string;
  timeSec: number;
  endSec?: number;
  kind: 'section' | 'user' | 'entrance' | 'transient';
  color: string;
}

export interface DrumEvent {
  id: string;
  timeSec: number;
  band: 'kick' | 'snare' | 'hihat' | 'cymbal' | 'percussion';
  strength: number; // 0..1 normalized onset energy
  peakDb: number;
  frequencyHintHz: number;
}

export interface VocalFrame {
  timeSec: number;
  energy: number; // 0..1
  pitchHz: number | null;
  voiced: boolean;
}

export interface AudioAnalysisReport {
  computedAt: string;
  method: 'client_dsp_estimate';
  bpm: number;
  bpmConfidence: number; // 0..1
  timeSignature: string;
  key: string;
  scale: 'Major' | 'Minor';
  keyConfidence: number; // 0..1
  sections: {
    id: string;
    label: string;
    startSec: number;
    endSec: number;
    energyDb: number;
  }[];
  detectedChords: {
    timeSec: number;
    endSec: number;
    chord: string;
  }[];
  dynamicChanges: {
    timeSec: number;
    deltaDb: number;
    direction: 'rise' | 'drop';
  }[];
  estimatedLoudnessLufs: number;
  stereoCorrelation: number; // -1..+1
  spectralCentroidHz: number;
  bandEnergyRatio: {
    sub: number;
    low: number;
    mid: number;
    presence: number;
    air: number;
  };
  likelySources: {
    label: string;
    basis: string;
    present: boolean;
  }[];
  drumEvents: DrumEvent[];
  vocalFrames: VocalFrame[];
  userOverrides?: {
    bpm?: number;
    key?: string;
    scale?: 'Major' | 'Minor';
    timeSignature?: string;
    notes?: string;
  };
}

export interface TrackEqSettings {
  lowGainDb: number; // 120 Hz shelf
  midGainDb: number; // 1 kHz peaking
  midFreqHz: number;
  highGainDb: number; // 8 kHz shelf
  enabled: boolean;
}

export interface TrackCompressorSettings {
  thresholdDb: number;
  ratio: number;
  attackMs: number;
  releaseMs: number;
  enabled: boolean;
}

export interface AudioTrackRecord {
  id: string;
  projectId: string;
  name: string;
  category: TrackCategory;
  color: string;
  origin: SeparationOrigin;
  parentTrackId: string | null;
  extractionMethod: string;
  modelId: string | null;
  profile: ProcessingProfile | null;
  confidenceNote: string | null;
  createdAt: string;
  audioBlobKey: string; // IndexedDB key
  metadata: AudioMetadata;
  peaks: number[]; // Real normalized peak summary for timeline rendering
  mute: boolean;
  solo: boolean;
  locked: boolean;
  phaseInvert: boolean;
  volumeDb: number; // -60..+6
  clipGainDb: number; // -24..+12
  pan: number; // -1..+1
  eq: TrackEqSettings;
  compressor: TrackCompressorSettings;
  reverbSend: number; // 0..1
  delaySend: number; // 0..1
  groupName: string | null;
}

export interface ExtractionNode {
  id: string;
  trackId: string;
  parentNodeId: string | null;
  label: string;
  category: TrackCategory;
  origin: SeparationOrigin;
  modelName: string;
  method: string;
  profile: ProcessingProfile | null;
  createdAt: string;
  confidenceNote: string;
}

export interface SeparationJobRecord {
  id: string;
  projectId: string;
  parentTrackId: string;
  modelId: string;
  modelName: string;
  profile: ProcessingProfile;
  targetStems: string[];
  status: 'queued' | 'running' | 'completed' | 'failed' | 'blocked_no_worker' | 'cancelled';
  progress: number;
  message: string;
  createdAt: string;
  completedAt: string | null;
}

export interface AssistantPipelineStep {
  stage: number;
  sourceParent: string;
  targetElement: string;
  modelId: string;
  modelName: string;
  profile: string;
  notes: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  feasibility?: 'feasible' | 'requires_worker' | 'ambiguous' | 'unsupported';
  clarifyingQuestion?: string;
  recommendedPipeline?: AssistantPipelineStep[];
  confidenceNote?: string;
  suggestedFollowUps?: string[];
  error?: boolean;
}

export interface MixerPreset {
  id: string;
  name: string;
  category: 'vocal' | 'drums' | 'bass' | 'master' | 'custom';
  eq: TrackEqSettings;
  compressor: TrackCompressorSettings;
  volumeDb: number;
}

export interface SplintProject {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  tracks: AudioTrackRecord[];
  extractionTree: ExtractionNode[];
  markers: TimelineMarker[];
  jobs: SeparationJobRecord[];
  analysis: AudioAnalysisReport | null;
  assistantHistory: AssistantMessage[];
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  snapToGrid: boolean;
}

export interface SeparationModelSpec {
  id: string;
  name: string;
  version: string;
  family: 'Demucs' | 'BS-RoFormer' | 'MDX-Net' | 'Open-Unmix' | 'Specialist' | 'DSP';
  runtime: 'python_pytorch' | 'client_dsp';
  supportedSources: string[];
  parentConstraint: string | null; // e.g. 'drums' or 'vocals' for recursive specialist
  sampleRateHz: number;
  requiredHardware: string;
  vramRecommendedGb: number;
  processingSpeed: 'Fast' | 'Moderate' | 'Slow' | 'Intensive';
  license: string;
  benchmarkSummary: string;
  notes: string;
}

export interface WorkerStatus {
  connected: boolean;
  mode: 'native_python_worker' | 'browser_preview' | 'worker_error' | 'worker_unreachable';
  reason: string | null;
  endpointLabel: string | null;
  hardware: {
    os?: string;
    cpu?: string;
    ramGb?: number;
    gpu?: string;
    vramGb?: number;
    backends?: string[];
  } | null;
  availableModels: string[];
}

export interface SpectralSelection {
  startSec: number;
  endSec: number;
  lowHz: number;
  highHz: number;
}

export interface StudioSettings {
  experienceMode: 'professional' | 'beginner';
  preferredSampleRate: 44100 | 48000 | 96000;
  defaultProfile: ProcessingProfile;
  localOnlyPrivacy: boolean;
  autoAnalyzeOnImport: boolean;
}

export const TRACK_COLORS: Record<TrackCategory, string> = {
  original: '#d4c3ca',
  vocals: '#7dd3fc',       // Glass Ice Blue
  backing_vocals: '#38bdf8', // Glass Sky Blue
  drums: '#fb7185',        // Rose Maroon
  kick: '#e11d48',         // Crimson Maroon
  snare: '#f43f5e',        // Bright Burgundy
  hihat: '#fda4af',        // Soft Rose
  percussion: '#be123c',   // Deep Maroon
  bass: '#0ea5e9',         // Deep Cerulean Glass
  guitar: '#bae6fd',       // Frost Blue
  piano: '#93c5fd',        // Pale Sapphire
  synth: '#60a5fa',        // Studio Glass Blue
  strings: '#c084fc',      // Plum Glass
  brass: '#f9a8d4',        // Wine Rose
  woodwinds: '#67e8f9',    // Ice Cyan
  mid: '#38bdf8',
  side: '#f43f5e',
  residual: '#a8909b',
  other: '#94a3b8',
};
