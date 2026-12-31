import { useState } from 'react';
import { RefreshCw, Check } from 'lucide-react';
import { SplintProject } from '../types/studio';
import { formatBytes, formatDb, formatHz, formatShortTime } from '../engine/format';

interface AnalysisViewProps {
  project: SplintProject | null;
  onReanalyze: () => void;
  onUpdateOverrides: (overrides: { bpm?: number; key?: string; scale?: 'Major' | 'Minor'; timeSignature?: string }) => void;
  onSeek: (timeSec: number) => void;
  onImportClick: () => void;
}

const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function AnalysisView({
  project,
  onReanalyze,
  onUpdateOverrides,
  onSeek,
  onImportClick,
}: AnalysisViewProps) {
  const primaryTrack = project?.tracks.find((t) => t.origin === 'original_import') || project?.tracks[0];
  const analysis = project?.analysis;

  const [bpmInput, setBpmInput] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState(false);

  if (!project || !primaryTrack) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">No Audio Loaded for Analysis</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import a recording to compute BPM, key, loudness, stereo correlation, spectral balance, chords, and transient sections locally.
        </p>
        <button
          onClick={onImportClick}
          className="glass-btn mt-5 rounded-md px-4 py-2 text-[13px] font-medium"
        >
          Import Recording
        </button>
      </div>
    );
  }

  const effectiveBpm = analysis?.userOverrides?.bpm ?? analysis?.bpm ?? 120;
  const effectiveKey = analysis?.userOverrides?.key ?? analysis?.key ?? 'C';
  const effectiveScale = analysis?.userOverrides?.scale ?? analysis?.scale ?? 'Major';
  const effectiveSig = analysis?.userOverrides?.timeSignature ?? analysis?.timeSignature ?? '4/4';

  const handleSaveBpm = () => {
    const num = Number(bpmInput);
    if (!Number.isFinite(num) || num < 40 || num > 260) return;
    onUpdateOverrides({ ...analysis?.userOverrides, bpm: Math.round(num * 10) / 10 });
    setBpmInput('');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
            Audio Analysis Report
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            {primaryTrack.metadata.fileName} · Client-side DSP estimate (verify before grid-quantizing stems)
          </p>
        </div>
        <button
          onClick={onReanalyze}
          className="flex items-center gap-2 rounded-md border border-hairline-strong bg-graphite px-3.5 py-2 text-[12px] font-medium text-ink-primary hover:bg-slate-panel transition-colors"
        >
          <RefreshCw size={13} />
          <span>Re-analyze Audio</span>
        </button>
      </div>

      {/* Source File Technical Metadata */}
      <section className="grid gap-4 rounded-xl border border-hairline bg-charcoal p-5 sm:grid-cols-2 lg:grid-cols-4 text-[13px]">
        <div>
          <p className="text-[11px] text-ink-muted">Format / Container</p>
          <p className="mt-1 font-mono font-medium text-ink-primary">{primaryTrack.metadata.formatLabel}</p>
        </div>
        <div>
          <p className="text-[11px] text-ink-muted">Sample Rate · Bit Depth</p>
          <p className="mt-1 font-mono font-medium text-ink-primary tabular-nums">
            {(primaryTrack.metadata.sampleRate / 1000).toFixed(1)} kHz ·{' '}
            {primaryTrack.metadata.bitDepth ? `${primaryTrack.metadata.bitDepth}-bit` : 'Compressed / Unknown'}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-ink-muted">Channels · Duration</p>
          <p className="mt-1 font-mono font-medium text-ink-primary tabular-nums">
            {primaryTrack.metadata.channels === 1 ? 'Mono (1ch)' : `Stereo (${primaryTrack.metadata.channels}ch)`} ·{' '}
            {formatShortTime(primaryTrack.metadata.durationSec)}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-ink-muted">File Size · Peak / RMS</p>
          <p className="mt-1 font-mono font-medium text-ink-primary tabular-nums">
            {formatBytes(primaryTrack.metadata.fileSizeBytes)} · {formatDb(primaryTrack.metadata.peakDb)} /{' '}
            {formatDb(primaryTrack.metadata.rmsDb)}
          </p>
        </div>
      </section>

      {analysis && (
        <>
          {/* Musical Estimates + User Correction Controls */}
          <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-hairline bg-charcoal p-5">
              <p className="text-[12px] text-ink-muted">Tempo (BPM)</p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-3xl font-semibold text-ink-primary tabular-nums">
                  {effectiveBpm}
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  est. {Math.round(analysis.bpmConfidence * 100)}% conf.
                </span>
              </div>
              <div className="mt-3 flex gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  placeholder="Correct BPM"
                  value={bpmInput}
                  onChange={(e) => setBpmInput(e.target.value)}
                  className="w-full rounded border border-hairline-strong bg-obsidian px-2 py-1 font-mono text-[12px] text-ink-primary focus:border-accent-blue focus:outline-none"
                />
                <button
                  onClick={handleSaveBpm}
                  className="rounded border border-hairline-strong bg-graphite px-2.5 py-1 text-[11px] font-medium text-ink-primary hover:bg-slate-panel"
                >
                  {savedNotice ? <Check size={12} className="text-emerald-400" /> : 'Set'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-charcoal p-5">
              <p className="text-[12px] text-ink-muted">Key &amp; Scale</p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-display text-2xl font-semibold text-ink-primary">
                  {effectiveKey} {effectiveScale}
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  est. {Math.round(analysis.keyConfidence * 100)}%
                </span>
              </div>
              <div className="mt-3 flex gap-1.5">
                <select
                  value={effectiveKey}
                  onChange={(e) => onUpdateOverrides({ ...analysis.userOverrides, key: e.target.value })}
                  className="flex-1 rounded border border-hairline-strong bg-obsidian px-2 py-1 text-[12px] text-ink-primary"
                >
                  {KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <select
                  value={effectiveScale}
                  onChange={(e) =>
                    onUpdateOverrides({
                      ...analysis.userOverrides,
                      scale: e.target.value as 'Major' | 'Minor',
                    })
                  }
                  className="flex-1 rounded border border-hairline-strong bg-obsidian px-2 py-1 text-[12px] text-ink-primary"
                >
                  <option value="Major">Major</option>
                  <option value="Minor">Minor</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-charcoal p-5">
              <p className="text-[12px] text-ink-muted">Loudness &amp; Dynamics</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-ink-primary tabular-nums">
                {analysis.estimatedLoudnessLufs} LUFS
              </p>
              <p className="mt-2 font-mono text-[12px] text-ink-secondary tabular-nums">
                Crest {primaryTrack.metadata.crestFactorDb} dB · DC {primaryTrack.metadata.dcOffset}
              </p>
              <div className="mt-3 flex items-center gap-2 text-[12px]">
                <span className="text-ink-muted">Meter:</span>
                <select
                  value={effectiveSig}
                  onChange={(e) => onUpdateOverrides({ ...analysis.userOverrides, timeSignature: e.target.value })}
                  className="rounded border border-hairline-strong bg-obsidian px-2 py-0.5 font-mono text-[12px] text-ink-primary"
                >
                  {['4/4', '3/4', '6/8', '5/4', '7/8'].map((sig) => (
                    <option key={sig} value={sig}>
                      {sig}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-charcoal p-5">
              <p className="text-[12px] text-ink-muted">Stereo &amp; Tonal Center</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-ink-primary tabular-nums">
                {analysis.stereoCorrelation >= 0 ? '+' : ''}
                {analysis.stereoCorrelation.toFixed(2)}
              </p>
              <p className="mt-2 font-mono text-[12px] text-ink-secondary tabular-nums">
                Centroid {formatHz(analysis.spectralCentroidHz)}
              </p>
              <p className="mt-2 text-[11px] text-ink-muted">
                +1.0 mono center · 0.0 wide stereo · negative phase issue
              </p>
            </div>
          </section>

          {/* Sections Timeline */}
          <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink-primary">Energy-Segmented Structure</h2>
              <span className="text-[12px] text-ink-muted">Click any block to jump playhead</span>
            </div>
            <div className="flex w-full gap-1 overflow-hidden rounded-lg">
              {analysis.sections.map((sec, i) => {
                const widthPct = Math.max(8, ((sec.endSec - sec.startSec) / Math.max(1, primaryTrack.metadata.durationSec)) * 100);
                const hues = ['#1e293b', '#1d4ed8', '#0e7490', '#4c1d95', '#334155', '#1f2937'];
                return (
                  <button
                    key={sec.id}
                    onClick={() => onSeek(sec.startSec)}
                    style={{ width: `${widthPct}%`, backgroundColor: hues[i % hues.length] }}
                    className="flex flex-col items-start p-3 text-left transition-opacity hover:opacity-90 border border-white/10 rounded"
                  >
                    <span className="truncate w-full text-[12px] font-medium text-white">{sec.label}</span>
                    <span className="mt-0.5 font-mono text-[11px] text-white/75 tabular-nums">
                      {formatShortTime(sec.startSec)} · {sec.energyDb} dB
                    </span>
                  </button>
                );
              })}
            </div>

            {analysis.dynamicChanges.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-secondary">
                <span className="text-ink-muted">Dynamic transitions:</span>
                {analysis.dynamicChanges.map((dc, i) => (
                  <button
                    key={i}
                    onClick={() => onSeek(dc.timeSec)}
                    className="font-mono hover:text-accent-cyan tabular-nums"
                  >
                    {formatShortTime(dc.timeSec)} ({dc.deltaDb > 0 ? '+' : ''}
                    {dc.deltaDb} dB)
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Band Distribution + Likely Sources */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-4">
              <h2 className="text-[15px] font-semibold text-ink-primary">Spectral Energy Distribution</h2>
              <div className="space-y-3">
                {[
                  { label: 'Sub (20–80 Hz)', ratio: analysis.bandEnergyRatio.sub, color: '#8b5cf6' },
                  { label: 'Low (80–300 Hz)', ratio: analysis.bandEnergyRatio.low, color: '#3b82f6' },
                  { label: 'Mid (300 Hz–2 kHz)', ratio: analysis.bandEnergyRatio.mid, color: '#06b6d4' },
                  { label: 'Presence (2–6 kHz)', ratio: analysis.bandEnergyRatio.presence, color: '#10b981' },
                  { label: 'Air (6 kHz+)', ratio: analysis.bandEnergyRatio.air, color: '#f59e0b' },
                ].map((band) => (
                  <div key={band.label} className="space-y-1">
                    <div className="flex justify-between text-[12px]">
                      <span className="text-ink-secondary">{band.label}</span>
                      <span className="font-mono text-ink-primary tabular-nums">{(band.ratio * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-obsidian">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.min(100, band.ratio * 100 * 1.4)}%`, backgroundColor: band.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-4">
              <h2 className="text-[15px] font-semibold text-ink-primary">Detected Signal Characteristics</h2>
              <div className="divide-y divide-hairline">
                {analysis.likelySources.map((src) => (
                  <div key={src.label} className="flex items-start justify-between gap-4 py-2.5 text-[13px]">
                    <div>
                      <p className="font-medium text-ink-primary">{src.label}</p>
                      <p className="text-[12px] text-ink-muted">{src.basis}</p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[11px] ${
                        src.present ? 'text-accent-cyan' : 'text-ink-muted'
                      }`}
                    >
                      {src.present ? 'Detected' : 'Low'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Detected Chords Strip */}
          {analysis.detectedChords.length > 0 && (
            <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-ink-primary">Estimated Harmonic Progression</h2>
                <span className="text-[12px] text-ink-muted">4-second chroma windows · click to audition</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {analysis.detectedChords.slice(0, 32).map((ch, idx) => (
                  <button
                    key={idx}
                    onClick={() => onSeek(ch.timeSec)}
                    className="rounded-md border border-hairline bg-obsidian px-2.5 py-1.5 text-left hover:border-accent-blue transition-colors"
                  >
                    <span className="block font-display text-[13px] font-semibold text-ink-primary">{ch.chord}</span>
                    <span className="block font-mono text-[10px] text-ink-muted tabular-nums">
                      {formatShortTime(ch.timeSec)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
