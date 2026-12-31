import { useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { NavSection, SpectralSelection, SplintProject } from '../types/studio';
import { computeSpectrogram } from '../engine/dsp';
import { audioEngine } from '../engine/multitrackEngine';
import { SpectrogramCanvas } from '../components/SpectrogramCanvas';
import { formatHz, formatTimecode } from '../engine/format';

interface SpectralEditorViewProps {
  project: SplintProject | null;
  currentTimeSec: number;
  selection: SpectralSelection | null;
  onSelectRegion: (sel: SpectralSelection | null) => void;
  onSeek: (timeSec: number) => void;
  onAskAssistantForSelection: (sel: SpectralSelection) => void;
  onNavigate: (section: NavSection) => void;
  onImportClick: () => void;
}

export function SpectralEditorView({
  project,
  currentTimeSec,
  selection,
  onSelectRegion,
  onSeek,
  onAskAssistantForSelection,
  onImportClick,
}: SpectralEditorViewProps) {
  const [selectedTrackId, setSelectedTrackId] = useState<string>(project?.tracks[0]?.id ?? '');
  const [fftSize, setFftSize] = useState<512 | 1024 | 2048>(1024);
  const [floorDb, setFloorDb] = useState(-84);

  const activeTrackId =
    project?.tracks.some((t) => t.id === selectedTrackId)
      ? selectedTrackId
      : project?.tracks[0]?.id ?? '';

  const buffer = activeTrackId ? audioEngine.getTrackBuffer(activeTrackId) : undefined;

  const spectrogramData = useMemo(() => {
    if (!buffer) return null;
    return computeSpectrogram(buffer, fftSize, 420);
  }, [buffer, fftSize]);

  if (!project || project.tracks.length === 0) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">Spectral Editor</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import an audio file to compute a real Hann-windowed STFT logarithmic spectrogram and highlight time-frequency regions.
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

  return (
    <div className="mx-auto max-w-[1320px] space-y-5 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
            Spectral Editor
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Drag across the spectrogram to select a time-frequency region, or click anywhere to seek the playhead.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[12px]">
          <select
            value={activeTrackId}
            onChange={(e) => setSelectedTrackId(e.target.value)}
            className="rounded-md border border-hairline-strong bg-charcoal px-3 py-1.5 text-ink-primary"
          >
            {project.tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={fftSize}
            onChange={(e) => setFftSize(Number(e.target.value) as 512 | 1024 | 2048)}
            className="rounded-md border border-hairline-strong bg-charcoal px-2.5 py-1.5 font-mono text-ink-primary"
          >
            <option value={512}>FFT 512 (Fast transients)</option>
            <option value={1024}>FFT 1024 (Balanced)</option>
            <option value={2048}>FFT 2048 (Fine harmonics)</option>
          </select>

          <label className="flex items-center gap-2 text-ink-secondary">
            <span>Floor</span>
            <input
              type="range"
              min={-96}
              max={-48}
              step={2}
              value={floorDb}
              onChange={(e) => setFloorDb(Number(e.target.value))}
              className="studio-slider w-20"
            />
            <span className="font-mono text-[11px] text-ink-primary tabular-nums">{floorDb} dB</span>
          </label>
        </div>
      </div>

      <SpectrogramCanvas
        data={spectrogramData}
        height={390}
        currentTimeSec={currentTimeSec}
        selection={selection}
        onSelect={onSelectRegion}
        onSeek={onSeek}
        gainFloorDb={floorDb}
      />

      {/* Selection Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-hairline bg-charcoal p-4 text-[13px]">
        {selection ? (
          <>
            <div className="flex flex-wrap items-center gap-5 font-mono tabular-nums">
              <div>
                <span className="text-[11px] text-ink-muted block">Time Window</span>
                <span className="text-ink-primary">
                  {formatTimecode(selection.startSec)} → {formatTimecode(selection.endSec)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-ink-muted block">Frequency Span</span>
                <span className="text-accent-cyan">
                  {formatHz(selection.lowHz)} – {formatHz(selection.highHz)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onSeek(selection.startSec)}
                className="rounded-md border border-hairline-strong bg-graphite px-3 py-1.5 text-[12px] font-medium text-ink-primary hover:bg-slate-panel"
              >
                Jump to Selection
              </button>
              <button
                onClick={() => onAskAssistantForSelection(selection)}
                className="glass-btn flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[12px] font-medium"
              >
                <Sparkles size={13} />
                <span>Plan Isolation with SPLINT AI</span>
              </button>
              <button
                onClick={() => onSelectRegion(null)}
                className="rounded-md p-1.5 text-ink-muted hover:bg-slate-panel hover:text-ink-primary"
                aria-label="Clear spectral selection"
              >
                <X size={15} />
              </button>
            </div>
          </>
        ) : (
          <p className="text-ink-secondary">
            No time-frequency region selected. Drag across any harmonic band or transient cluster above to send its exact coordinates to SPLINT AI for isolation planning.
          </p>
        )}
      </div>

      <p className="text-[12px] text-ink-muted">
        Note: Real FFT spectral editing previews frequency-domain regions accurately. Destructive spectral masking / neural inpainting requires the native Python/PyTorch worker or C++/JUCE spectral processor (planned milestone).
      </p>
    </div>
  );
}
