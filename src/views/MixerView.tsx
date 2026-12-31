import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { AudioTrackRecord, MixerPreset, SplintProject } from '../types/studio';
import { audioEngine } from '../engine/multitrackEngine';
import { formatDb } from '../engine/format';

interface MixerViewProps {
  project: SplintProject | null;
  isPlaying: boolean;
  masterVolumeDb: number;
  onMasterVolumeChange: (db: number) => void;
  onUpdateTrack: (trackId: string, patch: Partial<AudioTrackRecord>) => void;
  onImportClick: () => void;
}

const DEFAULT_PRESETS: MixerPreset[] = [
  {
    id: 'flat',
    name: 'Flat / Neutral',
    category: 'master',
    eq: { lowGainDb: 0, midGainDb: 0, midFreqHz: 1000, highGainDb: 0, enabled: false },
    compressor: { thresholdDb: -18, ratio: 3, attackMs: 10, releaseMs: 120, enabled: false },
    volumeDb: 0,
  },
  {
    id: 'vocal-air',
    name: 'Vocal Presence',
    category: 'vocal',
    eq: { lowGainDb: -2, midGainDb: 2.5, midFreqHz: 2400, highGainDb: 3, enabled: true },
    compressor: { thresholdDb: -20, ratio: 3.5, attackMs: 8, releaseMs: 90, enabled: true },
    volumeDb: 0,
  },
  {
    id: 'drum-punch',
    name: 'Drum Bus Punch',
    category: 'drums',
    eq: { lowGainDb: 2.5, midGainDb: -1.5, midFreqHz: 600, highGainDb: 2, enabled: true },
    compressor: { thresholdDb: -16, ratio: 4, attackMs: 25, releaseMs: 110, enabled: true },
    volumeDb: 0,
  },
];

export function MixerView({
  project,
  isPlaying,
  masterVolumeDb,
  onMasterVolumeChange,
  onUpdateTrack,
  onImportClick,
}: MixerViewProps) {
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [masterLevel, setMasterLevel] = useState(0);
  const [presets, setPresets] = useState<MixerPreset[]>(DEFAULT_PRESETS);

  useEffect(() => {
    if (!isPlaying || !project) {
      setLevels({});
      setMasterLevel(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const next: Record<string, number> = {};
      for (const t of project.tracks) {
        next[t.id] = audioEngine.getTrackLevel(t.id);
      }
      setLevels(next);
      setMasterLevel(audioEngine.getMasterLevel().peak);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, project]);

  if (!project || project.tracks.length === 0) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">Mixing Console</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import audio tracks to access the live Web Audio channel strips with 3-band EQ, dynamics compressor, pan, phase invert, and master bus limiter.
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

  const savePresetFromTrack = (track: AudioTrackRecord) => {
    const newPreset: MixerPreset = {
      id: `custom_${Date.now()}`,
      name: `${track.name.slice(0, 14)} Strip`,
      category: 'custom',
      eq: { ...track.eq },
      compressor: { ...track.compressor },
      volumeDb: track.volumeDb,
    };
    setPresets((prev) => [...prev, newPreset]);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden p-6 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-ink-primary">Mixing Console</h1>
          <p className="text-[12px] text-ink-secondary">
            Real-time Web Audio channel processing — EQ, Compressor, Pan, Phase Polarity, and Master Limiter.
          </p>
        </div>
        <span className="font-mono text-[11px] text-ink-muted">
          {presets.length} console presets loaded
        </span>
      </div>

      <div className="flex flex-1 gap-3 overflow-x-auto pb-2">
        {project.tracks.map((track) => {
          const meter = levels[track.id] ?? 0;
          return (
            <div
              key={track.id}
              className="flex w-[166px] shrink-0 flex-col justify-between rounded-xl border border-hairline bg-charcoal p-3 gap-3"
            >
              {/* Strip Header */}
              <div className="space-y-2">
                <div className="h-1 w-full rounded-full" style={{ backgroundColor: track.color }} />
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[12px] font-semibold text-ink-primary">{track.name}</span>
                  <button
                    onClick={() => savePresetFromTrack(track)}
                    title="Save strip settings as preset"
                    className="text-ink-muted hover:text-ink-primary"
                  >
                    <Save size={11} />
                  </button>
                </div>

                <select
                  onChange={(e) => {
                    const p = presets.find((pr) => pr.id === e.target.value);
                    if (p) {
                      onUpdateTrack(track.id, {
                        eq: { ...p.eq },
                        compressor: { ...p.compressor },
                      });
                    }
                    e.target.value = '';
                  }}
                  defaultValue=""
                  className="w-full rounded border border-hairline bg-obsidian px-1.5 py-1 text-[10px] text-ink-secondary"
                >
                  <option value="" disabled>
                    Apply preset…
                  </option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3-Band EQ */}
              <div className="space-y-1.5 border-t border-hairline pt-2 text-[10px]">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-ink-secondary">3-Band EQ</span>
                  <button
                    onClick={() => onUpdateTrack(track.id, { eq: { ...track.eq, enabled: !track.eq.enabled } })}
                    className={`rounded px-1.5 py-0.5 font-mono ${
                      track.eq.enabled ? 'bg-accent-cyan/20 text-accent-cyan' : 'bg-graphite text-ink-muted'
                    }`}
                  >
                    {track.eq.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                {([
                  { label: 'Low', key: 'lowGainDb' as const, val: track.eq.lowGainDb },
                  { label: 'Mid', key: 'midGainDb' as const, val: track.eq.midGainDb },
                  { label: 'High', key: 'highGainDb' as const, val: track.eq.highGainDb },
                ]).map((band) => (
                  <div key={band.key} className="flex items-center gap-1.5">
                    <span className="w-7 text-ink-muted">{band.label}</span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={band.val}
                      onChange={(e) =>
                        onUpdateTrack(track.id, {
                          eq: { ...track.eq, enabled: true, [band.key]: Number(e.target.value) },
                        })
                      }
                      className="studio-slider flex-1"
                    />
                    <span className="w-7 text-right font-mono text-ink-muted tabular-nums">
                      {band.val > 0 ? `+${band.val.toFixed(0)}` : band.val.toFixed(0)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Compressor */}
              <div className="space-y-1 border-t border-hairline pt-2 text-[10px]">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-ink-secondary">Compressor</span>
                  <button
                    onClick={() =>
                      onUpdateTrack(track.id, {
                        compressor: { ...track.compressor, enabled: !track.compressor.enabled },
                      })
                    }
                    className={`rounded px-1.5 py-0.5 font-mono ${
                      track.compressor.enabled ? 'bg-accent-blue/20 text-accent-blue' : 'bg-graphite text-ink-muted'
                    }`}
                  >
                    {track.compressor.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-7 text-ink-muted">Thr</span>
                  <input
                    type="range"
                    min={-40}
                    max={0}
                    step={1}
                    value={track.compressor.thresholdDb}
                    onChange={(e) =>
                      onUpdateTrack(track.id, {
                        compressor: {
                          ...track.compressor,
                          enabled: true,
                          thresholdDb: Number(e.target.value),
                        },
                      })
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="w-7 text-right font-mono text-ink-muted tabular-nums">
                    {track.compressor.thresholdDb}
                  </span>
                </div>
              </div>

              {/* Pan */}
              <div className="border-t border-hairline pt-2 text-[10px]">
                <div className="flex justify-between text-ink-muted">
                  <span>Pan</span>
                  <span className="font-mono tabular-nums">
                    {Math.abs(track.pan) < 0.04 ? 'C' : track.pan < 0 ? `L${Math.round(-track.pan * 100)}` : `R${Math.round(track.pan * 100)}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={track.pan}
                  onChange={(e) => onUpdateTrack(track.id, { pan: Number(e.target.value) })}
                  className="studio-slider mt-1 w-full"
                />
              </div>

              {/* Vertical Fader + Live Peak Meter */}
              <div className="flex flex-1 items-center justify-center gap-4 border-t border-hairline pt-3 min-h-[148px]">
                <input
                  type="range"
                  min={-60}
                  max={6}
                  step={0.5}
                  value={track.volumeDb}
                  onChange={(e) => onUpdateTrack(track.id, { volumeDb: Number(e.target.value) })}
                  className="studio-fader h-[132px]"
                  aria-label={`${track.name} volume fader`}
                />
                <div className="relative h-[132px] w-2.5 overflow-hidden rounded-full bg-obsidian border border-hairline">
                  <div
                    className={`absolute bottom-0 left-0 right-0 transition-[height] duration-75 ${
                      meter > 0.92 ? 'bg-red-500' : meter > 0.72 ? 'bg-amber-400' : 'bg-accent-cyan'
                    }`}
                    style={{ height: `${Math.min(100, meter * 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-center font-mono text-[11px] text-ink-primary tabular-nums">
                  {formatDb(track.volumeDb)}
                </p>
                <div className="flex gap-1">
                  <button
                    onClick={() => onUpdateTrack(track.id, { mute: !track.mute })}
                    className={`flex-1 rounded py-1 text-[11px] font-semibold ${
                      track.mute ? 'bg-red-500/25 text-red-300' : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    M
                  </button>
                  <button
                    onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                    className={`flex-1 rounded py-1 text-[11px] font-semibold ${
                      track.solo ? 'bg-amber-500/25 text-amber-200' : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    S
                  </button>
                  <button
                    onClick={() => onUpdateTrack(track.id, { phaseInvert: !track.phaseInvert })}
                    className={`flex-1 rounded py-1 font-mono text-[11px] font-semibold ${
                      track.phaseInvert ? 'bg-accent-violet/25 text-violet-200' : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    Ø
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Master Bus Strip */}
        <div className="glass-panel flex w-[166px] shrink-0 flex-col justify-between rounded-xl p-3 gap-3">
          <div>
            <div className="h-1 w-full rounded-full bg-gradient-to-r from-maroon-bright via-accent-blue to-accent-cyan" />
            <p className="mt-2 text-[13px] font-semibold text-ink-primary">Master Bus</p>
            <p className="text-[11px] text-ink-muted">Limiter -0.5 dB</p>
          </div>
          <div className="flex flex-1 items-center justify-center gap-4 min-h-[148px]">
            <input
              type="range"
              min={-48}
              max={6}
              step={0.5}
              value={masterVolumeDb}
              onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
              className="studio-fader h-[170px]"
              aria-label="Master bus volume fader"
            />
            <div className="relative h-[170px] w-3 overflow-hidden rounded-full bg-obsidian border border-hairline">
              <div
                className={`absolute bottom-0 left-0 right-0 transition-[height] duration-75 ${
                  masterLevel > 0.94 ? 'bg-red-500' : masterLevel > 0.72 ? 'bg-maroon-bright' : 'bg-accent-cyan'
                }`}
                style={{ height: `${Math.min(100, masterLevel * 100)}%` }}
              />
            </div>
          </div>
          <p className="text-center font-mono text-[12px] font-semibold text-ink-primary tabular-nums">
            {formatDb(masterVolumeDb)}
          </p>
        </div>
      </div>
    </div>
  );
}
