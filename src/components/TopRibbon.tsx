import { useEffect, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  Cpu,
  Download,
  Drum,
  FolderKanban,
  GitBranch,
  Layers,
  Mic2,
  Pause,
  Play,
  PlusSquare,
  Repeat,
  ScanSearch,
  Settings,
  SlidersVertical,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { NavSection, SplintProject } from '../types/studio';
import { formatTimecode } from '../engine/format';
import { AuditionMode, audioEngine } from '../engine/multitrackEngine';
import { SplintLogo } from './SplintLogo';

interface TopRibbonProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  project: SplintProject | null;
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  auditionMode: AuditionMode;
  workerConnected: boolean;
  onAuditionModeChange: (mode: AuditionMode) => void;
  onPlayPause: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onImportClick: () => void;
  onExportClick: () => void;
}

const RIBBON_GROUPS: {
  id: string;
  items: { id: NavSection; label: string; icon: typeof FolderKanban }[];
}[] = [
  {
    id: 'session',
    items: [
      { id: 'home', label: 'Projects', icon: FolderKanban },
      { id: 'new-session', label: 'New', icon: PlusSquare },
    ],
  },
  {
    id: 'daw',
    items: [
      { id: 'multitrack', label: 'Multitrack', icon: AudioWaveform },
      { id: 'mixer', label: 'Mixer', icon: SlidersVertical },
      { id: 'spectral', label: 'Spectral', icon: Activity },
    ],
  },
  {
    id: 'extract',
    items: [
      { id: 'separation', label: 'Separate', icon: Layers },
      { id: 'recursive', label: 'Tree', icon: GitBranch },
      { id: 'analysis', label: 'Analysis', icon: ScanSearch },
      { id: 'vocal', label: 'Vocals', icon: Mic2 },
      { id: 'drum', label: 'Drums', icon: Drum },
      { id: 'assistant', label: 'SPLINT AI', icon: Sparkles },
    ],
  },
  {
    id: 'system',
    items: [
      { id: 'export', label: 'Export', icon: Download },
      { id: 'models', label: 'Models', icon: Cpu },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function TopRibbon({
  activeSection,
  onSelectSection,
  project,
  isPlaying,
  currentTimeSec,
  durationSec,
  auditionMode,
  workerConnected,
  onAuditionModeChange,
  onPlayPause,
  onStop,
  onToggleLoop,
  onImportClick,
  onExportClick,
}: TopRibbonProps) {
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
  const trackCount = project?.tracks.length ?? 0;

  return (
    <header className="shrink-0 border-b border-hairline bg-[#160a10]/95 backdrop-blur-md">
      {/* Row 1: Logic Pro-Style Control Bar + Frosted Glass Blue LCD */}
      <div className="flex h-14 items-center justify-between gap-4 border-b border-hairline/80 px-4">
        {/* Zone 1: Brand + Active Project */}
        <div className="flex min-w-0 items-center gap-3 shrink-0">
          <button
            onClick={() => onSelectSection('home')}
            className="flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            title="Splint Deconstruction AI"
          >
            <SplintLogo size={26} />
            <span className="font-display text-[15px] font-semibold tracking-tight text-ink-primary">
              Splint
            </span>
          </button>
          {project && (
            <>
              <span className="text-hairline-strong" aria-hidden="true">/</span>
              <span className="hidden sm:inline max-w-[180px] truncate text-[12px] font-medium text-ink-secondary">
                {project.name}
              </span>
            </>
          )}
        </div>

        {/* Zone 2: Center Transport + Recessed Glass Blue LCD Display */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1">
            <button
              onClick={onStop}
              disabled={!hasAudio}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-hairline bg-obsidian/80 text-ink-secondary hover:border-hairline-strong hover:text-ink-primary disabled:opacity-35 transition-colors"
              title="Stop"
              aria-label="Stop"
            >
              <Square size={11} fill="currentColor" />
            </button>
            <button
              onClick={onPlayPause}
              disabled={!hasAudio}
              className={`flex h-8 w-9 items-center justify-center rounded-md border transition-colors disabled:opacity-35 ${
                isPlaying
                  ? 'border-accent-cyan bg-accent-blue text-[#071622] shadow-[0_0_12px_rgba(56,189,248,0.4)]'
                  : 'border-accent-blue/40 bg-[#152d3e]/75 text-[#e0f2fe] hover:bg-accent-blue hover:text-[#071622]'
              }`}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause size={13} fill="currentColor" />
              ) : (
                <Play size={13} fill="currentColor" className="ml-0.5" />
              )}
            </button>
            <button
              onClick={onToggleLoop}
              disabled={!hasAudio}
              className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors disabled:opacity-35 ${
                project?.loopEnabled
                  ? 'border-accent-cyan/60 bg-accent-blue/25 text-accent-cyan'
                  : 'border-hairline bg-obsidian/80 text-ink-secondary hover:border-hairline-strong hover:text-ink-primary'
              }`}
              title="Toggle Loop"
              aria-label="Toggle Loop"
            >
              <Repeat size={13} />
            </button>
          </div>

          {/* Logic-style Recessed Glass Blue LCD */}
          <div className="glass-panel hidden md:flex items-center gap-3.5 rounded-md px-3.5 py-1.5 shadow-inner">
            <div className="flex items-baseline gap-1.5 font-mono tabular-nums whitespace-nowrap">
              <span className="text-[14px] font-semibold tracking-tight text-[#e0f2fe]">
                {formatTimecode(currentTimeSec)}
              </span>
              <span className="text-[11px] text-accent-cyan/60">
                / {formatTimecode(durationSec)}
              </span>
            </div>

            <div className="h-4 w-px bg-accent-blue/25" />

            <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
              <span className="text-ink-primary">
                {bpm ? `${Math.round(bpm)} BPM` : '— BPM'}
              </span>
              <span className="text-accent-cyan">
                {key ? `${key} ${scale === 'Minor' ? 'min' : 'maj'}` : '— KEY'}
              </span>
              {trackCount > 0 && (
                <span className="hidden xl:inline text-ink-secondary">
                  {trackCount} {trackCount === 1 ? 'trk' : 'trks'}
                </span>
              )}
            </div>

            {hasDerived && (
              <>
                <div className="h-4 w-px bg-accent-blue/25" />
                <div className="flex items-center gap-0.5 rounded bg-obsidian/70 p-0.5" role="group" aria-label="Comparison audition mode">
                  {([
                    { id: 'mix', label: 'Mix' },
                    { id: 'original', label: 'Orig' },
                    { id: 'derived_only', label: 'Stems' },
                    { id: 'residual', label: 'Delta' },
                  ] as { id: AuditionMode; label: string }[]).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => onAuditionModeChange(m.id)}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        auditionMode === m.id
                          ? 'bg-accent-blue text-[#071622]'
                          : 'text-ink-muted hover:text-ink-primary'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="h-4 w-px bg-accent-blue/25" />
            <div className="flex w-16 flex-col gap-1" title="Master bus live level">
              <div className="h-1 w-full overflow-hidden rounded-full bg-obsidian">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    meter.peak > 0.94 ? 'bg-red-500' : meter.peak > 0.72 ? 'bg-maroon-bright' : 'bg-accent-cyan'
                  }`}
                  style={{ width: `${Math.min(100, meter.peak * 100)}%` }}
                />
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-obsidian">
                <div
                  className="h-full bg-accent-blue transition-[width] duration-75"
                  style={{ width: `${Math.min(100, meter.rms * 140)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Zone 3: Engine Status & Primary Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={() => onSelectSection('models')}
            className={`hidden xl:flex items-center rounded-md border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              workerConnected
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-maroon-bright/40 bg-maroon-deep/45 text-[#f9cbd6] hover:bg-maroon-deep/75'
            }`}
            title="View neural separation worker status"
          >
            {workerConnected ? 'PyTorch GPU Ready' : 'Connect AI Worker'}
          </button>
          <button
            onClick={onImportClick}
            className="flex items-center gap-1.5 rounded-md border border-hairline-strong bg-graphite px-3 py-1.5 text-[12px] font-medium text-ink-primary hover:bg-slate-panel transition-colors whitespace-nowrap shrink-0"
          >
            <Upload size={13} />
            <span className="hidden sm:inline">Import</span>
          </button>
          {hasAudio && (
            <button
              onClick={onExportClick}
              className="glass-btn rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Export
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Horizontal Logic Pro-Style DAW Ribbon */}
      <nav
        className="flex items-center gap-1 overflow-x-auto bg-gradient-to-b from-[#200e16] to-[#170b11] px-3 py-1.5"
        aria-label="DAW ribbon navigation"
      >
        {RIBBON_GROUPS.map((group, gIdx) => (
          <div key={group.id} className="flex items-center gap-0.5 shrink-0">
            {gIdx > 0 && <div className="mx-1.5 h-5 w-px bg-hairline shrink-0" aria-hidden="true" />}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectSection(item.id)}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] font-medium transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-accent-blue/50 bg-[#163448]/70 text-[#e0f2fe] shadow-[inset_0_1px_0_rgba(186,230,253,0.2)]'
                      : 'border-transparent text-ink-secondary hover:bg-slate-panel/75 hover:text-ink-primary'
                  }`}
                >
                  <Icon
                    size={13}
                    className={active ? 'text-accent-cyan shrink-0' : 'text-ink-muted shrink-0'}
                  />
                  <span>{item.label}</span>
                  {item.id === 'multitrack' && trackCount > 0 && (
                    <span className="font-mono text-[10px] text-accent-cyan/80 tabular-nums">
                      {trackCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
    </header>
  );
}
