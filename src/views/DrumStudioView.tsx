import { useState } from 'react';
import { Download } from 'lucide-react';
import { DrumEvent, SplintProject } from '../types/studio';
import { encodeDrumEventsToMidi, triggerDownload } from '../engine/audioExport';
import { formatShortTime } from '../engine/format';

interface DrumStudioViewProps {
  project: SplintProject | null;
  currentTimeSec: number;
  onSeek: (timeSec: number) => void;
  onImportClick: () => void;
}

const BAND_CONFIG: { id: DrumEvent['band']; label: string; color: string; gmNote: string }[] = [
  { id: 'cymbal', label: 'Cymbals', color: '#fde047', gmNote: 'GM 49 Crash' },
  { id: 'hihat', label: 'Hi-Hats', color: '#facc15', gmNote: 'GM 42 Closed HH' },
  { id: 'snare', label: 'Snare', color: '#fbbf24', gmNote: 'GM 38 Snare' },
  { id: 'percussion', label: 'Percussion', color: '#d97706', gmNote: 'GM 39 Clap/Perc' },
  { id: 'kick', label: 'Kick', color: '#ea580c', gmNote: 'GM 36 Kick' },
];

export function DrumStudioView({
  project,
  currentTimeSec,
  onSeek,
  onImportClick,
}: DrumStudioViewProps) {
  const [minStrength, setMinStrength] = useState(0.2);
  const events = project?.analysis?.drumEvents ?? [];
  const primary = project?.tracks.find((t) => t.origin === 'original_import') || project?.tracks[0];
  const duration = primary?.metadata.durationSec ?? 0;
  const bpm = project?.analysis?.userOverrides?.bpm ?? project?.analysis?.bpm ?? 120;

  if (!project || !primary) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">Drum Studio</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import an audio recording to run spectral-flux transient onset detection, classify rhythmic bands, and export detected MIDI (.mid).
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

  const filtered = events.filter((e) => e.strength >= minStrength);

  const handleExportMidi = () => {
    const blob = encodeDrumEventsToMidi(filtered, bpm);
    const safeName = project.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerDownload(blob, `${safeName}_detected_transients.mid`);
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
            Drum Studio &amp; Transient Map
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Real spectral-flux onset events grouped by frequency band. Clearly distinct from recovered neural audio stems.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-[12px] text-ink-secondary">
            <span>Sensitivity</span>
            <input
              type="range"
              min={0.1}
              max={0.85}
              step={0.05}
              value={1 - minStrength}
              onChange={(e) => setMinStrength(Number((1 - Number(e.target.value)).toFixed(2)))}
              className="studio-slider w-24"
            />
          </label>
          <button
            onClick={handleExportMidi}
            disabled={filtered.length === 0}
            className="glass-btn flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[12px] font-medium disabled:opacity-40"
          >
            <Download size={13} />
            <span>Export Detected MIDI ({filtered.length})</span>
          </button>
        </div>
      </div>

      {/* Band Lanes Timeline */}
      <div className="overflow-hidden rounded-xl border border-hairline bg-charcoal divide-y divide-hairline">
        {BAND_CONFIG.map((band) => {
          const bandEvents = filtered.filter((e) => e.band === band.id);
          return (
            <div key={band.id} className="flex items-stretch">
              <div className="w-[180px] shrink-0 border-r border-hairline px-4 py-3 flex flex-col justify-center">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-ink-primary">{band.label}</span>
                  <span className="font-mono text-[11px] text-ink-muted tabular-nums">{bandEvents.length}</span>
                </div>
                <span className="mt-0.5 font-mono text-[10px] text-ink-muted">{band.gmNote}</span>
              </div>
              <div
                onClick={(e) => {
                  if (!duration) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  onSeek(Math.max(0, Math.min(duration, ((e.clientX - rect.left) / rect.width) * duration)));
                }}
                className="relative flex-1 min-h-[52px] bg-obsidian cursor-crosshair overflow-hidden"
              >
                {duration > 0 &&
                  bandEvents.map((evt) => {
                    const leftPct = (evt.timeSec / duration) * 100;
                    const hPct = Math.max(25, evt.strength * 88);
                    return (
                      <div
                        key={evt.id}
                        title={`${band.label} @ ${formatShortTime(evt.timeSec)} (${evt.peakDb} dB)`}
                        className="absolute bottom-0 w-[3px] -translate-x-1/2 rounded-t-sm"
                        style={{
                          left: `${leftPct}%`,
                          height: `${hPct}%`,
                          backgroundColor: band.color,
                          opacity: 0.45 + evt.strength * 0.55,
                        }}
                      />
                    );
                  })}
                {duration > 0 && (
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-white/80"
                    style={{ left: `${(currentTimeSec / duration) * 100}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[12px] text-ink-muted">
        Important engineering note: Spectral-flux transient detection identifies likely rhythmic onset positions and exports standard General MIDI notes for sequencing or triggering samples. Isolating clean individual kick/snare audio waveforms from a dense mix requires the recursive <code className="font-mono text-ink-primary">DrumSep</code> PyTorch model connected via the native worker.
      </p>
    </div>
  );
}
