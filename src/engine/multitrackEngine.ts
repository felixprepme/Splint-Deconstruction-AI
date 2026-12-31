import { AudioTrackRecord } from '../types/studio';
import { dbToGain } from './audioExport';

interface TrackNodeChain {
  source: AudioBufferSourceNode;
  gain: GainNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  panner: StereoPannerNode;
  analyser: AnalyserNode;
}

export type AuditionMode = 'mix' | 'original' | 'derived_only' | 'residual';

/**
 * Sample-accurate synchronized Web Audio multitrack engine.
 * Uses ONE shared AudioContext master clock to keep all tracks phase-aligned.
 */
export class MultitrackAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private chains = new Map<string, TrackNodeChain>();
  private activeTracks: AudioTrackRecord[] = [];
  private isPlaying = false;
  private startCtxTime = 0;
  private startOffsetSec = 0;
  private pausedOffsetSec = 0;
  private durationSec = 0;
  private masterVolumeDb = 0;
  private loopEnabled = false;
  private loopStartSec = 0;
  private loopEndSec = 0;
  private auditionMode: AuditionMode = 'mix';
  private meterScratch = new Float32Array(512);

  ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = dbToGain(this.masterVolumeDb);

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -0.5;
      this.masterLimiter.knee.value = 0;
      this.masterLimiter.ratio.value = 20;
      this.masterLimiter.attack.value = 0.002;
      this.masterLimiter.release.value = 0.08;

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 512;

      this.masterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  async decodeFile(file: File): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    return ctx.decodeAudioData(arrayBuffer);
  }

  setTrackBuffer(trackId: string, buffer: AudioBuffer): void {
    this.buffers.set(trackId, buffer);
    this.recomputeDuration();
  }

  getTrackBuffer(trackId: string): AudioBuffer | undefined {
    return this.buffers.get(trackId);
  }

  getAllBuffers(): Map<string, AudioBuffer> {
    return this.buffers;
  }

  removeTrackBuffer(trackId: string): void {
    this.buffers.delete(trackId);
    const chain = this.chains.get(trackId);
    if (chain) {
      try {
        chain.source.stop();
        chain.source.disconnect();
      } catch {
        // already stopped
      }
      this.chains.delete(trackId);
    }
    this.recomputeDuration();
  }

  clearProjectBuffers(): void {
    this.stop();
    this.buffers.clear();
    this.durationSec = 0;
  }

  private recomputeDuration(): void {
    let max = 0;
    for (const buf of this.buffers.values()) {
      if (buf.duration > max) max = buf.duration;
    }
    this.durationSec = max;
  }

  getDuration(): number {
    return this.durationSec;
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  getCurrentTime(): number {
    if (!this.isPlaying || !this.ctx) {
      return this.pausedOffsetSec;
    }
    const elapsed = this.ctx.currentTime - this.startCtxTime;
    let pos = this.startOffsetSec + elapsed;
    if (this.loopEnabled && this.loopEndSec > this.loopStartSec + 0.1 && pos >= this.loopEndSec) {
      const span = this.loopEndSec - this.loopStartSec;
      pos = this.loopStartSec + ((pos - this.loopStartSec) % span);
      // Reschedule loop cleanly
      this.seek(pos);
      return pos;
    }
    if (this.durationSec > 0 && pos >= this.durationSec) {
      this.stop();
      return 0;
    }
    return Math.max(0, pos);
  }

  setMasterVolumeDb(db: number): void {
    this.masterVolumeDb = db;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(dbToGain(db), this.ctx.currentTime, 0.015);
    }
  }

  setLoop(enabled: boolean, startSec: number, endSec: number): void {
    this.loopEnabled = enabled;
    this.loopStartSec = Math.max(0, startSec);
    this.loopEndSec = Math.max(0, endSec);
  }

  setAuditionMode(mode: AuditionMode): void {
    this.auditionMode = mode;
    this.applyTrackParameters(this.activeTracks);
  }

  syncTracks(tracks: AudioTrackRecord[]): void {
    this.activeTracks = tracks;
    this.applyTrackParameters(tracks);
  }

  private isTrackAudible(track: AudioTrackRecord, tracks: AudioTrackRecord[]): { audible: boolean; invertForResidual: boolean } {
    const hasSolo = tracks.some((t) => t.solo);
    const isOriginal = track.origin === 'original_import';

    if (this.auditionMode === 'original') {
      return { audible: isOriginal, invertForResidual: false };
    }
    if (this.auditionMode === 'derived_only') {
      if (isOriginal) return { audible: false, invertForResidual: false };
      return { audible: hasSolo ? track.solo : !track.mute, invertForResidual: false };
    }
    if (this.auditionMode === 'residual') {
      // Original (+) summed with phase-inverted derived stems (-)
      if (isOriginal) return { audible: true, invertForResidual: false };
      return { audible: !track.mute, invertForResidual: true };
    }

    // Standard mix mode
    if (hasSolo) return { audible: track.solo, invertForResidual: false };
    return { audible: !track.mute, invertForResidual: false };
  }

  private applyTrackParameters(tracks: AudioTrackRecord[]): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const track of tracks) {
      const chain = this.chains.get(track.id);
      if (!chain) continue;

      const { audible, invertForResidual } = this.isTrackAudible(track, tracks);
      const polarity = (track.phaseInvert ? -1 : 1) * (invertForResidual ? -1 : 1);
      const targetGain = audible
        ? dbToGain(track.volumeDb) * dbToGain(track.clipGainDb) * polarity
        : 0;

      chain.gain.gain.setTargetAtTime(targetGain, now, 0.012);
      chain.low.gain.setTargetAtTime(track.eq.enabled ? track.eq.lowGainDb : 0, now, 0.02);
      chain.mid.frequency.setTargetAtTime(track.eq.midFreqHz || 1000, now, 0.02);
      chain.mid.gain.setTargetAtTime(track.eq.enabled ? track.eq.midGainDb : 0, now, 0.02);
      chain.high.gain.setTargetAtTime(track.eq.enabled ? track.eq.highGainDb : 0, now, 0.02);

      if (track.compressor.enabled) {
        chain.comp.threshold.setTargetAtTime(track.compressor.thresholdDb, now, 0.02);
        chain.comp.ratio.setTargetAtTime(track.compressor.ratio, now, 0.02);
        chain.comp.attack.setTargetAtTime(track.compressor.attackMs / 1000, now, 0.02);
        chain.comp.release.setTargetAtTime(track.compressor.releaseMs / 1000, now, 0.02);
      } else {
        chain.comp.threshold.setTargetAtTime(0, now, 0.02);
        chain.comp.ratio.setTargetAtTime(1, now, 0.02);
      }

      chain.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, track.pan)), now, 0.015);
    }
  }

  private tearDownSources(): void {
    for (const chain of this.chains.values()) {
      try {
        chain.source.stop();
        chain.source.disconnect();
        chain.gain.disconnect();
        chain.panner.disconnect();
      } catch {
        // ignore stopped nodes
      }
    }
    this.chains.clear();
  }

  async play(tracks: AudioTrackRecord[], offsetSec?: number): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.activeTracks = tracks;
    this.tearDownSources();

    const startAt = Math.max(0, Math.min(this.durationSec, offsetSec ?? this.pausedOffsetSec));
    const scheduleTime = ctx.currentTime + 0.02;

    for (const track of tracks) {
      const buf = this.buffers.get(track.id);
      if (!buf || startAt >= buf.duration) continue;

      const source = ctx.createBufferSource();
      source.buffer = buf;

      const gain = ctx.createGain();
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 120;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.Q.value = 1.2;
      mid.frequency.value = track.eq.midFreqHz || 1000;

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 8000;

      const comp = ctx.createDynamicsCompressor();
      const panner = ctx.createStereoPanner();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      source.connect(gain);
      gain.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(comp);
      comp.connect(panner);
      panner.connect(analyser);
      analyser.connect(this.masterGain!);

      this.chains.set(track.id, { source, gain, low, mid, high, comp, panner, analyser });
      source.start(scheduleTime, startAt);
    }

    this.applyTrackParameters(tracks);
    this.startCtxTime = scheduleTime;
    this.startOffsetSec = startAt;
    this.isPlaying = true;
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.pausedOffsetSec = this.getCurrentTime();
    this.tearDownSources();
    this.isPlaying = false;
  }

  stop(): void {
    this.tearDownSources();
    this.isPlaying = false;
    this.pausedOffsetSec = 0;
    this.startOffsetSec = 0;
  }

  seek(offsetSec: number): void {
    const clamped = Math.max(0, Math.min(this.durationSec, offsetSec));
    this.pausedOffsetSec = clamped;
    if (this.isPlaying) {
      void this.play(this.activeTracks, clamped);
    }
  }

  getMasterLevel(): { peak: number; rms: number } {
    if (!this.masterAnalyser || !this.isPlaying) return { peak: 0, rms: 0 };
    this.masterAnalyser.getFloatTimeDomainData(this.meterScratch);
    let peak = 0;
    let sq = 0;
    for (let i = 0; i < this.meterScratch.length; i++) {
      const s = this.meterScratch[i];
      const abs = s < 0 ? -s : s;
      if (abs > peak) peak = abs;
      sq += s * s;
    }
    return {
      peak: Math.min(1, peak),
      rms: Math.min(1, Math.sqrt(sq / this.meterScratch.length)),
    };
  }

  getTrackLevel(trackId: string): number {
    const chain = this.chains.get(trackId);
    if (!chain || !this.isPlaying) return 0;
    const buf = new Float32Array(256);
    chain.analyser.getFloatTimeDomainData(buf);
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const abs = buf[i] < 0 ? -buf[i] : buf[i];
      if (abs > peak) peak = abs;
    }
    return Math.min(1, peak);
  }
}

export const audioEngine = new MultitrackAudioEngine();
