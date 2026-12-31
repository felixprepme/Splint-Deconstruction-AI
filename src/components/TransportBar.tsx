import { useEffect, useState } from 'react';
import {
  Pause,
  Play,
  Repeat,
  Square,
  Upload,
} from 'lucide-react';
import { SplintProject } from '../types/studio';
import { formatTimecode } from '../engine/format';
import { AuditionMode, audioEngine } from '../engine/multitrackEngine';

interface TransportBarProps {
  project: SplintProject | null;
  sectionLabel: string;
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  auditionMode: AuditionMode;
  onAuditionModeChange: (mode: AuditionMode) => void;
  onPlayPause: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onImportClick: () => void;
  onExportClick: () => void;
}

export function TransportBar({
  project,
  sectionLabel,
  isPlaying,
  currentTimeSec,
  durationSec,
  auditionMode,
  onAuditionModeChange,
  onPlayPause,
  onStop,
  onToggleLoop,
  onImportClick,
  onExportClick,
}: TransportBarProps) {
  const [meter, setMeter] = useState({ peak: 0, rms: 0 });

  useEffect(() => {
    if (!isPlaying) {
      setMeter({ peak: 0, rms: 0 });
      return;
    }
    let raf = 0;
    const tick = () => {
      setMeter(audioEngine.getMasterLevel());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const bpm = project?.analysis?.userOverrides?.bpm ?? project?.analysis?.bpm ?? null;
  const key = project?.analysis?.userOverrides?.key ?? project?.analysis?.key ?? null;
  const scale = project?.analysis?.userOverrides?.scale ?? project?.analysis?.scale ?? null;
  const hasAudio = durationSec > 0;
  const hasDerived = Boolean(project?.tracks.some((t) => t.origin !== 'original_import'));

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-hairline bg-charcoal/95 backdrop-blur-md px-4">
      {/* Left: Breadcrumb / Session */}
      <div className="flex min-w-0 items-center gap-2 text-[13px]">
        <span className="truncate font-medium text-ink-secondary whitespace-nowrap">
          {project ? project.name : 'Workspace'}
        </span>
        <span className="text-ink-muted" aria-hidden="true">
          /
        </span>
        <span className="truncate font-semibold text-ink-primary whitespace-nowrap">
          {sectionLabel}
        </span>
      </div>

      {/* Center: Studio Transport Clock */}
      {hasAudio && (
        <div className="hidden lg:flex items-center gap-3 rounded-md glass-panel px-2.5 py-1">
          <div className="flex items-center gap-1">
            <button
              onClick={onStop}
              className="flex h-7 w-7 items-center justify-center rounded text-ink-secondary hover:bg-slate-panel hover:text-ink-primary transition-colors"
              title="Stop and return to start"
              aria-label="Stop"
            >
              <Square size={12} fill="currentColor" />
            </button>
            <button
              onClick={onPlayPause}
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                isPlaying
                  ? 'bg-accent-blue text-[#0a141c]'
                  : 'bg-slate-panel text-ink-primary hover:bg-accent-blue hover:text-[#0a141c]'
              }`}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" className="ml-0.5" />}
            </button>
            <button
              onClick={onToggleLoop}
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                project?.loopEnabled
                  ? 'bg-accent-blue/25 text-accent-cyan border border-accent-blue/40'
                  : 'text-ink-secondary hover:bg-slate-panel hover:text-ink-primary'
              }`}
              title="Toggle loop"
              aria-label="Toggle loop"
            >
              <Repeat size={13} />
            </button>
          </div>

          <div className="h-4 w-px bg-hairline" />

          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-[13px] font-medium text-ink-primary">
              {formatTimecode(currentTimeSec)}
            </span>
            <span className="text-[11px] text-ink-muted">
              / {formatTimecode(durationSec)}
            </span>
          </div>

          {(bpm || key) && (
            <>
              <div className="h-4 w-px bg-hairline" />
              <div className="flex items-center gap-2 font-mono text-[11px] text-ink-secondary tabular-nums whitespace-nowrap">
                {bpm && <span>{Math.round(bpm)} BPM</span>}
                {key && (
                  <span>
                    {key} {scale === 'Minor' ? 'Min' : 'Maj'}
                  </span>
                )}
              </div>
            </>
          )}

          {hasDerived && (
            <>
              <div className="h-4 w-px bg-hairline" />
              <div className="flex items-center gap-0.5 rounded bg-graphite p-0.5" role="group" aria-label="Comparison audition mode">
                {([
                  { id: 'mix', label: 'Mix' },
                  { id: 'original', label: 'Orig' },
                  { id: 'derived_only', label: 'Stems' },
                  { id: 'residual', label: 'Delta' },
                ] as { id: AuditionMode; label: string }[]).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => onAuditionModeChange(m.id)}
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      auditionMode === m.id
                        ? 'bg-accent-blue text-[#081826]'
                        : 'text-ink-muted hover:text-ink-primary'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="h-4 w-px bg-hairline" />
          <div className="flex w-16 flex-col gap-1" title="Master bus live level">
            <div className="h-1 w-full overflow-hidden rounded-full bg-graphite">
              <div
                className={`h-full transition-[width] duration-75 ${
                  meter.peak > 0.94 ? 'bg-red-500' : meter.peak > 0.72 ? 'bg-amber-400' : 'bg-accent-cyan'
                }`}
                style={{ width: `${Math.min(100, meter.peak * 100)}%` }}
              />
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-graphite">
              <div
                className="h-full bg-accent-blue transition-[width] duration-75"
                style={{ width: `${Math.min(100, meter.rms * 140)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Right: Primary Actions */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          onClick={onImportClick}
          className="flex items-center gap-1.5 rounded-md border border-hairline-strong bg-graphite px-3 py-1.5 text-[12px] font-medium text-ink-primary hover:bg-slate-panel transition-colors whitespace-nowrap shrink-0"
        >
          <Upload size={13} />
          <span>Import Audio</span>
        </button>
            {hasAudio && (
          <button
            onClick={onExportClick}
            className="glass-btn rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Export
          </button>
        )}
      </div>
    </header>
  );
}
