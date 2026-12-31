import { useState } from 'react';
import { Download, FileJson, Music } from 'lucide-react';
import { SplintProject } from '../types/studio';
import {
  WavBitDepth,
  encodeAudioBufferToWav,
  encodeDrumEventsToMidi,
  renderTracksToBuffer,
  triggerDownload,
} from '../engine/audioExport';
import { audioEngine } from '../engine/multitrackEngine';
import { formatShortTime } from '../engine/format';

interface ExportCentreViewProps {
  project: SplintProject | null;
  defaultSampleRate: 44100 | 48000 | 96000;
  onImportClick: () => void;
}

export function ExportCentreView({
  project,
  defaultSampleRate,
  onImportClick,
}: ExportCentreViewProps) {
  const [bitDepth, setBitDepth] = useState<WavBitDepth>(24);
  const [sampleRate, setSampleRate] = useState<number>(defaultSampleRate);
  const [includeMasterFx, setIncludeMasterFx] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!project || project.tracks.length === 0) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">Export Centre</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import audio recordings to render true 16-bit, 24-bit, or 32-bit float WAV stems, full mixdowns, transient MIDI, and session manifests.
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

  const safeProjectName = project.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'splint_session';

  const toggleTrack = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExportSingle = async (trackId: string, raw = false) => {
    const track = project.tracks.find((t) => t.id === trackId);
    const buf = audioEngine.getTrackBuffer(trackId);
    if (!track || !buf) {
      setStatusMessage('Audio buffer not loaded in memory.');
      return;
    }
    setBusy(true);
    setStatusMessage(`Rendering ${track.name}…`);
    try {
      const rendered = raw
        ? buf
        : await renderTracksToBuffer([track], audioEngine.getAllBuffers(), sampleRate, false);
      const blob = encodeAudioBufferToWav(rendered, bitDepth);
      const safeTrack = track.name.replace(/[^a-zA-Z0-9_-]/g, '_');
      triggerDownload(blob, `${safeProjectName}_${safeTrack}_${bitDepth}bit.wav`);
      setStatusMessage(`Exported ${track.name} (${bitDepth}-bit WAV, ${(rendered.sampleRate / 1000).toFixed(1)} kHz).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMixdown = async (onlySelected: boolean) => {
    const targets = onlySelected
      ? project.tracks.filter((t) => selectedIds.includes(t.id))
      : project.tracks.filter((t) => {
          const hasSolo = project.tracks.some((x) => x.solo);
          return hasSolo ? t.solo : !t.mute;
        });

    if (targets.length === 0) {
      setStatusMessage('Select at least one audible track to export.');
      return;
    }

    setBusy(true);
    setStatusMessage(`Rendering ${targets.length} tracks via OfflineAudioContext…`);
    try {
      const rendered = await renderTracksToBuffer(
        targets,
        audioEngine.getAllBuffers(),
        sampleRate,
        includeMasterFx
      );
      const blob = encodeAudioBufferToWav(rendered, bitDepth);
      const suffix = onlySelected ? 'selected_sum' : 'mixdown';
      triggerDownload(blob, `${safeProjectName}_${suffix}_${bitDepth}bit.wav`);
      setStatusMessage(`Exported ${suffix} (${bitDepth}-bit WAV, ${(sampleRate / 1000).toFixed(1)} kHz).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Mixdown export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMidi = () => {
    const events = project.analysis?.drumEvents ?? [];
    if (events.length === 0) {
      setStatusMessage('No detected drum transient events available.');
      return;
    }
    const bpm = project.analysis?.userOverrides?.bpm ?? project.analysis?.bpm ?? 120;
    const blob = encodeDrumEventsToMidi(events, bpm);
    triggerDownload(blob, `${safeProjectName}_detected_transients.mid`);
    setStatusMessage(`Exported ${events.length} detected drum transient notes (.mid).`);
  };

  const handleExportManifest = () => {
    const manifest = {
      format: 'splint-deconstruction-session-v1',
      exportedAt: new Date().toISOString(),
      project: {
        name: project.name,
        description: project.description,
        analysis: project.analysis,
        markers: project.markers,
        extractionTree: project.extractionTree,
        tracks: project.tracks.map(({ peaks: _peaks, ...rest }) => rest),
      },
    };
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `${safeProjectName}_manifest.json`);
    setStatusMessage('Exported DAW session metadata manifest (.json).');
  };

  return (
    <div className="mx-auto max-w-[1160px] space-y-6 p-6 lg:p-8">
      <div className="border-b border-hairline pb-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
          Export Centre
        </h1>
        <p className="mt-1 text-[13px] text-ink-secondary">
          True client-side OfflineAudioContext WAV rendering, Standard MIDI transient export, and session interchange manifest.
        </p>
      </div>

      {/* Format & Bit Depth Settings */}
      <div className="grid gap-4 rounded-xl border border-hairline bg-charcoal p-5 sm:grid-cols-3 text-[13px]">
        <div>
          <p className="text-[12px] font-medium text-ink-secondary">Bit Depth (WAV)</p>
          <div className="mt-2 flex gap-1.5">
            {([16, 24, 32] as WavBitDepth[]).map((bd) => (
              <button
                key={bd}
                onClick={() => setBitDepth(bd)}
                className={`flex-1 rounded-md border py-1.5 font-mono text-[12px] transition-colors ${
                  bitDepth === bd
                    ? 'border-accent-blue bg-accent-blue/15 text-ink-primary'
                    : 'border-hairline bg-obsidian text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {bd === 32 ? '32f' : `${bd}-bit`}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[12px] font-medium text-ink-secondary">Sample Rate</p>
          <select
            value={sampleRate}
            onChange={(e) => setSampleRate(Number(e.target.value))}
            className="mt-2 w-full rounded-md border border-hairline-strong bg-obsidian px-3 py-1.5 font-mono text-[12px] text-ink-primary"
          >
            <option value={44100}>44.1 kHz (CD / Standard)</option>
            <option value={48000}>48.0 kHz (Video / Studio)</option>
            <option value={96000}>96.0 kHz (High Resolution)</option>
          </select>
        </div>

        <div>
          <p className="text-[12px] font-medium text-ink-secondary">Mixdown Processing</p>
          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[12px] text-ink-primary">
            <input
              type="checkbox"
              checked={includeMasterFx}
              onChange={(e) => setIncludeMasterFx(e.target.checked)}
              className="accent-accent-blue"
            />
            <span>Apply Master Bus Limiter (-0.8 dB)</span>
          </label>
        </div>
      </div>

      {/* Primary Render Buttons */}
      <div className="flex flex-wrap gap-3">
        <button
          disabled={busy}
          onClick={() => void handleExportMixdown(false)}
          className="glass-btn flex items-center gap-2 rounded-md px-4 py-2 text-[13px] font-medium disabled:opacity-45"
        >
          <Download size={14} />
          <span>Render Audible Mixdown (.wav)</span>
        </button>
        <button
          disabled={busy || selectedIds.length === 0}
          onClick={() => void handleExportMixdown(true)}
          className="flex items-center gap-2 rounded-md border border-hairline-strong bg-graphite px-4 py-2 text-[13px] font-medium text-ink-primary hover:bg-slate-panel disabled:opacity-40"
        >
          <Download size={14} />
          <span>Render Selected ({selectedIds.length})</span>
        </button>
        <button
          onClick={handleExportMidi}
          className="flex items-center gap-2 rounded-md border border-hairline-strong bg-graphite px-4 py-2 text-[13px] font-medium text-ink-primary hover:bg-slate-panel"
        >
          <Music size={14} />
          <span>Export Transient MIDI (.mid)</span>
        </button>
        <button
          onClick={handleExportManifest}
          className="flex items-center gap-2 rounded-md border border-hairline-strong bg-graphite px-4 py-2 text-[13px] font-medium text-ink-primary hover:bg-slate-panel"
        >
          <FileJson size={14} />
          <span>Export Session Manifest (.json)</span>
        </button>
      </div>

      {statusMessage && (
        <p className="rounded-md border border-accent-cyan/30 bg-accent-cyan/10 px-3.5 py-2 font-mono text-[12px] text-accent-cyan">
          {statusMessage}
        </p>
      )}

      {/* Individual Track List */}
      <section className="overflow-hidden rounded-xl border border-hairline bg-charcoal divide-y divide-hairline">
        {project.tracks.map((track) => {
          const checked = selectedIds.includes(track.id);
          return (
            <div key={track.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 text-[13px]">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTrack(track.id)}
                  className="accent-accent-blue"
                />
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: track.color }} />
                <span className="truncate font-medium text-ink-primary">{track.name}</span>
                <span className="hidden sm:inline font-mono text-[11px] text-ink-muted tabular-nums">
                  {formatShortTime(track.metadata.durationSec)} · {(track.metadata.sampleRate / 1000).toFixed(1)} kHz
                </span>
              </label>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  disabled={busy}
                  onClick={() => void handleExportSingle(track.id, true)}
                  className="rounded border border-hairline bg-obsidian px-2.5 py-1 text-[11px] text-ink-secondary hover:text-ink-primary"
                >
                  Dry WAV
                </button>
                <button
                  disabled={busy}
                  onClick={() => void handleExportSingle(track.id, false)}
                  className="rounded border border-hairline-strong bg-graphite px-2.5 py-1 text-[11px] font-medium text-ink-primary hover:bg-slate-panel"
                >
                  Processed WAV
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <p className="text-[12px] text-ink-muted">
        Compressed/alternate native encoders (AIFF, FLAC, MP3) are planned for the Tauri 2 desktop C++/JUCE &amp; FFmpeg packaging stage and are intentionally not spoofed with WAV containers in the browser preview.
      </p>
    </div>
  );
}
