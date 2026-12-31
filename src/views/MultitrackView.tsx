import { useState } from 'react';
import {
  Copy,
  Flag,
  Lock,
  Plus,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
  Activity,
  Layers,
  X,
} from 'lucide-react';
import {
  AudioTrackRecord,
  NavSection,
  SplintProject,
} from '../types/studio';
import { WaveformCanvas } from '../components/WaveformCanvas';
import { formatBytes, formatDb, formatShortTime, formatTimecode } from '../engine/format';

import { BrowserSplitMode } from '../engine/stemSeparator';

interface MultitrackViewProps {
  project: SplintProject | null;
  currentTimeSec: number;
  durationSec: number;
  separationBusy: boolean;
  separationProgress: { pct: number; stage: string } | null;
  onQuickSeparate: (parentTrackId: string, mode: BrowserSplitMode) => Promise<void>;
  onSeek: (timeSec: number) => void;
  onUpdateTrack: (trackId: string, patch: Partial<AudioTrackRecord>) => void;
  onDuplicateTrack: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onAddMarker: (label: string, timeSec: number) => void;
  onUpdateLoop: (enabled: boolean, startSec: number, endSec: number) => void;
  onNavigate: (section: NavSection) => void;
  onImportClick: () => void;
}

export function MultitrackView({
  project,
  currentTimeSec,
  durationSec,
  separationBusy,
  separationProgress,
  onQuickSeparate,
  onSeek,
  onUpdateTrack,
  onDuplicateTrack,
  onDeleteTrack,
  onAddMarker,
  onUpdateLoop,
  onNavigate,
  onImportClick,
}: MultitrackViewProps) {
  const [zoom, setZoom] = useState(1);
  const [selectedTrackId, setSelectedTrackId] = useState<string>(project?.tracks[0]?.id ?? '');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [markerLabel, setMarkerLabel] = useState('');
  const [splitMode, setSplitMode] = useState<BrowserSplitMode>('full_6');

  if (!project || project.tracks.length === 0) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">Multitrack Studio Empty</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import an audio recording or multiple synchronized stems to inspect real waveforms, control mute/solo/phase, and mix on a sample-accurate Web Audio timeline.
        </p>
        <button
          onClick={onImportClick}
          className="glass-btn mt-5 rounded-md px-4 py-2 text-[13px] font-medium"
        >
          Import Audio
        </button>
      </div>
    );
  }

  const activeSelectedId = project.tracks.some((t) => t.id === selectedTrackId)
    ? selectedTrackId
    : project.tracks[0].id;
  const selectedTrack = project.tracks.find((t) => t.id === activeSelectedId)!;
  const effectiveDuration = Math.max(durationSec, ...project.tracks.map((t) => t.metadata.durationSec), 0.1);

  const handleAddMarker = () => {
    const label = markerLabel.trim() || `Marker ${project.markers.length + 1}`;
    onAddMarker(label, currentTimeSec);
    setMarkerLabel('');
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Compact Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline bg-graphite px-4 py-2 text-[12px]">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
            className="flex h-7 w-7 items-center justify-center rounded border border-hairline bg-obsidian text-ink-secondary hover:text-ink-primary"
            title="Zoom out timeline"
            aria-label="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <span className="w-10 text-center font-mono text-[11px] text-ink-secondary tabular-nums">
            {zoom.toFixed(1)}×
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
            className="flex h-7 w-7 items-center justify-center rounded border border-hairline bg-obsidian text-ink-secondary hover:text-ink-primary"
            title="Zoom in timeline"
            aria-label="Zoom in"
          >
            <ZoomIn size={13} />
          </button>

          <div className="mx-1 h-4 w-px bg-hairline" />

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={markerLabel}
              onChange={(e) => setMarkerLabel(e.target.value)}
              placeholder="Marker label…"
              className="w-32 rounded border border-hairline bg-obsidian px-2 py-1 text-[11px] text-ink-primary placeholder:text-ink-muted focus:border-accent-blue focus:outline-none"
            />
            <button
              onClick={handleAddMarker}
              className="flex h-7 items-center gap-1 rounded border border-hairline bg-obsidian px-2.5 text-[11px] font-medium text-ink-primary hover:bg-slate-panel whitespace-nowrap"
            >
              <Flag size={11} />
              <span>Add Marker</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Direct DAW Full-Stem Separation Control */}
          <div className="flex items-center gap-1 rounded-md border border-accent-blue/35 bg-[#122634]/55 p-0.5">
            <select
              value={splitMode}
              onChange={(e) => setSplitMode(e.target.value as BrowserSplitMode)}
              disabled={separationBusy}
              className="bg-transparent px-2 py-1 text-[11px] font-medium text-accent-cyan focus:outline-none"
              aria-label="Stem split mode"
            >
              <option value="full_6" className="bg-charcoal text-ink-primary">6-Stem Clean DSP</option>
              <option value="core_4" className="bg-charcoal text-ink-primary">4-Stem Clean DSP</option>
              <option value="mid_side" className="bg-charcoal text-ink-primary">Mid / Side (Exact)</option>
            </select>
            <button
              onClick={() => void onQuickSeparate(selectedTrack.id, splitMode)}
              disabled={separationBusy}
              className="glass-btn flex h-6 items-center gap-1.5 rounded px-2.5 text-[11px] font-semibold disabled:opacity-45 whitespace-nowrap"
              title="Zero-phase LR4 + 4096-pt 2D-smoothed Wiener split (smooth preview). Connect local PyTorch Demucs worker for studio-isolated vocals/drums."
            >
              <Layers size={11} />
              <span>{separationBusy ? 'Separating…' : 'Separate Stems'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px] text-ink-muted tabular-nums">
            <button
              onClick={() => onUpdateLoop(project.loopEnabled, currentTimeSec, Math.max(currentTimeSec + 4, project.loopEndSec || effectiveDuration))}
              className="rounded border border-hairline bg-obsidian px-2 py-1 text-ink-secondary hover:text-ink-primary"
              title="Set loop start at playhead"
            >
              L-In
            </button>
            <button
              onClick={() => onUpdateLoop(project.loopEnabled, project.loopStartSec, Math.max(project.loopStartSec + 1, currentTimeSec))}
              className="rounded border border-hairline bg-obsidian px-2 py-1 text-ink-secondary hover:text-ink-primary"
              title="Set loop end at playhead"
            >
              L-Out
            </button>
          </div>
          <button
            onClick={onImportClick}
            className="flex h-7 items-center gap-1 rounded border border-hairline-strong bg-obsidian px-2.5 text-[11px] font-medium text-ink-primary hover:bg-slate-panel whitespace-nowrap"
          >
            <Plus size={12} />
            <span>Add Stem</span>
          </button>
        </div>
      </div>

      {/* Live STFT Separation Progress Strip */}
      {separationProgress && (
        <div className="flex items-center gap-3 border-b border-accent-blue/30 bg-[#122634]/75 px-4 py-2 text-[12px]">
          <span className="font-medium text-accent-cyan whitespace-nowrap">
            {separationProgress.stage}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-obsidian">
            <div
              className="h-full bg-gradient-to-r from-maroon-bright via-accent-blue to-accent-cyan transition-[width] duration-150"
              style={{ width: `${separationProgress.pct}%` }}
            />
          </div>
          <span className="w-10 text-right font-mono text-[11px] text-ink-primary tabular-nums">
            {separationProgress.pct}%
          </span>
        </div>
      )}

      {/* Main Split: Left Portrait Track Inspector + Timeline Tracks */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Portrait Track Inspector (Logic Pro-style Channel Strip) */}
        {inspectorOpen && (
          <aside className="flex w-[216px] shrink-0 flex-col border-r border-hairline bg-charcoal overflow-y-auto p-3.5 justify-between gap-4">
            <div className="space-y-4">
              {/* Track Identity Header */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-accent-cyan/80">
                    Inspector
                  </span>
                  <button
                    onClick={() => setInspectorOpen(false)}
                    className="flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:bg-slate-panel hover:text-ink-primary transition-colors"
                    title="Hide track inspector"
                    aria-label="Hide track inspector"
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <span
                    className="h-5 w-1.5 shrink-0 rounded-sm"
                    style={{ backgroundColor: selectedTrack.color }}
                  />
                  <h2 className="truncate text-[14px] font-semibold text-ink-primary leading-tight">
                    {selectedTrack.name}
                  </h2>
                </div>
                <p className="text-[11px] leading-snug text-ink-secondary">
                  {selectedTrack.extractionMethod}
                </p>
              </div>

              {/* Portrait Channel Strip: M/S/Ø + Vertical Fader */}
              <div className="rounded-lg border border-hairline bg-obsidian/70 p-3 space-y-3">
                <div className="flex items-center justify-center gap-1.5">
                  <button
                    onClick={() => onUpdateTrack(selectedTrack.id, { mute: !selectedTrack.mute })}
                    className={`h-6 flex-1 rounded text-[11px] font-semibold transition-colors ${
                      selectedTrack.mute
                        ? 'bg-red-500/25 text-red-300 border border-red-500/40'
                        : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                    }`}
                    title="Mute track"
                  >
                    M
                  </button>
                  <button
                    onClick={() => onUpdateTrack(selectedTrack.id, { solo: !selectedTrack.solo })}
                    className={`h-6 flex-1 rounded text-[11px] font-semibold transition-colors ${
                      selectedTrack.solo
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-500/40'
                        : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                    }`}
                    title="Solo track"
                  >
                    S
                  </button>
                  <button
                    onClick={() => onUpdateTrack(selectedTrack.id, { phaseInvert: !selectedTrack.phaseInvert })}
                    className={`h-6 flex-1 rounded font-mono text-[11px] font-semibold transition-colors ${
                      selectedTrack.phaseInvert
                        ? 'bg-accent-violet/25 text-violet-200 border border-accent-violet/40'
                        : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                    }`}
                    title="Invert phase (180°)"
                  >
                    Ø
                  </button>
                </div>

                {/* Tall Portrait Volume Fader */}
                <div className="flex flex-col items-center gap-1.5 py-1">
                  <div className="flex h-[150px] items-center justify-center gap-2.5">
                    <div className="flex h-full flex-col justify-between py-0.5 text-right font-mono text-[9px] text-ink-muted tabular-nums select-none">
                      <span>+6</span>
                      <span>0</span>
                      <span>-12</span>
                      <span>-24</span>
                      <span>-∞</span>
                    </div>
                    <input
                      type="range"
                      min={-48}
                      max={6}
                      step={0.5}
                      value={selectedTrack.volumeDb}
                      onChange={(e) =>
                        onUpdateTrack(selectedTrack.id, { volumeDb: Number(e.target.value) })
                      }
                      className="studio-fader h-full"
                      aria-label="Channel volume fader"
                    />
                  </div>
                  <span className="font-mono text-[11px] font-medium text-accent-cyan tabular-nums">
                    {selectedTrack.volumeDb <= -48
                      ? '-∞ dB'
                      : `${selectedTrack.volumeDb > 0 ? '+' : ''}${selectedTrack.volumeDb.toFixed(1)} dB`}
                  </span>
                </div>

                {/* Stereo Pan & Clip Gain */}
                <div className="space-y-2.5 border-t border-hairline/80 pt-2.5 text-[11px]">
                  <div>
                    <div className="flex justify-between text-ink-secondary">
                      <span>Pan</span>
                      <span className="font-mono tabular-nums">
                        {Math.abs(selectedTrack.pan) < 0.04
                          ? 'C'
                          : selectedTrack.pan < 0
                            ? `L${Math.round(-selectedTrack.pan * 100)}`
                            : `R${Math.round(selectedTrack.pan * 100)}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={selectedTrack.pan}
                      onChange={(e) =>
                        onUpdateTrack(selectedTrack.id, { pan: Number(e.target.value) })
                      }
                      className="studio-slider mt-1 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-ink-secondary">
                      <span>Clip Gain</span>
                      <span className="font-mono tabular-nums">{formatDb(selectedTrack.clipGainDb)}</span>
                    </div>
                    <input
                      type="range"
                      min={-18}
                      max={12}
                      step={0.5}
                      value={selectedTrack.clipGainDb}
                      onChange={(e) =>
                        onUpdateTrack(selectedTrack.id, { clipGainDb: Number(e.target.value) })
                      }
                      className="studio-slider mt-1 w-full"
                    />
                  </div>
                </div>
              </div>

              {/* Compact Portrait Metadata */}
              <dl className="space-y-1.5 border-t border-hairline pt-3 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Format</dt>
                  <dd className="truncate font-mono text-ink-primary">{selectedTrack.metadata.formatLabel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Rate</dt>
                  <dd className="font-mono text-ink-primary tabular-nums">
                    {(selectedTrack.metadata.sampleRate / 1000).toFixed(1)} kHz
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Depth</dt>
                  <dd className="font-mono text-ink-primary tabular-nums">
                    {selectedTrack.metadata.bitDepth ? `${selectedTrack.metadata.bitDepth}-bit` : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Peak/RMS</dt>
                  <dd className="font-mono text-ink-primary tabular-nums">
                    {formatDb(selectedTrack.metadata.peakDb)} / {formatDb(selectedTrack.metadata.rmsDb)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted">Size</dt>
                  <dd className="font-mono text-ink-primary tabular-nums">
                    {formatBytes(selectedTrack.metadata.fileSizeBytes)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Portrait Action Stack */}
            <div className="space-y-1.5 border-t border-hairline pt-3">
              <button
                onClick={() => onNavigate('spectral')}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-hairline-strong bg-graphite px-2.5 py-1.5 text-[11px] font-medium text-ink-primary hover:bg-slate-panel transition-colors"
              >
                <Activity size={12} />
                <span>Spectral Editor</span>
              </button>
              <button
                onClick={() => onNavigate('separation')}
                className="glass-btn flex w-full items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors"
              >
                <Layers size={12} />
                <span>Decompose Track</span>
              </button>
              <div className="flex gap-1.5 pt-0.5">
                <button
                  onClick={() => onDuplicateTrack(selectedTrack.id)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-hairline bg-obsidian px-2 py-1.5 text-[11px] text-ink-secondary hover:text-ink-primary transition-colors"
                >
                  <Copy size={11} />
                  <span>Copy</span>
                </button>
                <button
                  onClick={() => onDeleteTrack(selectedTrack.id)}
                  disabled={project.tracks.length <= 1 || selectedTrack.locked}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-hairline bg-obsidian px-2 py-1.5 text-[11px] text-red-400 hover:bg-red-500/10 disabled:opacity-35 transition-colors"
                >
                  <Trash2 size={11} />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* Track Lanes */}
        <div className="flex-1 min-w-0 overflow-y-auto bg-obsidian">
          {/* Ruler / Markers Bar */}
          <div className="sticky top-0 z-10 flex border-b border-hairline bg-charcoal">
            <div className="w-[260px] shrink-0 border-r border-hairline px-3 py-1.5 text-[11px] font-medium text-ink-muted flex items-center justify-between">
              <span>Tracks ({project.tracks.length})</span>
              <span className="font-mono tabular-nums">{formatTimecode(currentTimeSec)}</span>
            </div>
            <div className="flex-1 overflow-hidden px-3 py-1.5 flex items-center gap-3 overflow-x-auto">
              {project.markers.length === 0 ? (
                <span className="text-[11px] text-ink-muted">Click any waveform to seek · Click a track for left inspector</span>
              ) : (
                project.markers.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => onSeek(m.timeSec)}
                    className="flex items-center gap-1 rounded bg-graphite px-2 py-0.5 text-[11px] text-ink-secondary hover:text-ink-primary whitespace-nowrap shrink-0"
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: m.color }} />
                    <span>{m.label}</span>
                    <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                      {formatShortTime(m.timeSec)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="divide-y divide-hairline">
            {project.tracks.map((track) => {
              const isSelected = track.id === activeSelectedId;
              const isAudible = project.tracks.some((t) => t.solo) ? track.solo : !track.mute;
              return (
                <div
                  key={track.id}
                  onClick={() => {
                    setSelectedTrackId(track.id);
                    setInspectorOpen(true);
                  }}
                  className={`flex min-h-[96px] cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#22121b] ring-1 ring-inset ring-accent-blue/35'
                      : 'bg-obsidian/90 hover:bg-[#190c13]'
                  }`}
                >
                  {/* Track Header */}
                  <div className="w-[260px] shrink-0 border-r border-hairline p-3 flex flex-col justify-between gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-3 w-1.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: track.color }}
                        />
                        <input
                          type="text"
                          value={track.name}
                          disabled={track.locked}
                          onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
                          onClick={(e) => e.stopPropagation()}
                          className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold text-ink-primary focus:outline-none focus:underline disabled:opacity-80"
                          aria-label="Track name"
                        />
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { locked: !track.locked });
                        }}
                        className="text-ink-muted hover:text-ink-primary"
                        title={track.locked ? 'Unlock track' : 'Lock track'}
                        aria-label={track.locked ? 'Unlock track' : 'Lock track'}
                      >
                        {track.locked ? <Lock size={12} /> : <Unlock size={12} />}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { mute: !track.mute });
                        }}
                        className={`h-6 w-7 rounded text-[11px] font-semibold transition-colors ${
                          track.mute
                            ? 'bg-red-500/25 text-red-300 border border-red-500/40'
                            : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                        }`}
                        title="Mute track"
                      >
                        M
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { solo: !track.solo });
                        }}
                        className={`h-6 w-7 rounded text-[11px] font-semibold transition-colors ${
                          track.solo
                            ? 'bg-amber-500/25 text-amber-200 border border-amber-500/40'
                            : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                        }`}
                        title="Solo track"
                      >
                        S
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { phaseInvert: !track.phaseInvert });
                        }}
                        className={`h-6 w-7 rounded font-mono text-[11px] font-semibold transition-colors ${
                          track.phaseInvert
                            ? 'bg-accent-violet/25 text-violet-200 border border-accent-violet/40'
                            : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                        }`}
                        title="Invert phase (180° polarity)"
                      >
                        Ø
                      </button>
                      <div className="flex flex-1 items-center gap-1.5 pl-1">
                        <input
                          type="range"
                          min={-48}
                          max={6}
                          step={0.5}
                          value={track.volumeDb}
                          onChange={(e) =>
                            onUpdateTrack(track.id, { volumeDb: Number(e.target.value) })
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="studio-slider flex-1"
                          aria-label="Track volume"
                        />
                        <span className="w-11 text-right font-mono text-[10px] text-ink-muted tabular-nums">
                          {track.volumeDb <= -48 ? '-∞' : `${track.volumeDb > 0 ? '+' : ''}${track.volumeDb.toFixed(0)}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-ink-muted">
                      <span className="truncate">{track.extractionMethod}</span>
                      <span className="font-mono tabular-nums">
                        Pan {Math.abs(track.pan) < 0.04 ? 'C' : track.pan < 0 ? `L${Math.round(-track.pan * 100)}` : `R${Math.round(track.pan * 100)}`}
                      </span>
                    </div>
                  </div>

                  {/* Waveform Region */}
                  <div className="flex flex-1 items-center px-2 py-2 overflow-hidden">
                    <WaveformCanvas
                      peaks={track.peaks}
                      durationSec={effectiveDuration}
                      currentTimeSec={currentTimeSec}
                      color={track.color}
                      height={76}
                      zoom={zoom}
                      loopEnabled={project.loopEnabled}
                      loopStartSec={project.loopStartSec}
                      loopEndSec={project.loopEndSec}
                      markers={project.markers}
                      onSeek={onSeek}
                      muted={!isAudible}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>
    </div>
  );
}
