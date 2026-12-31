import { useRef, useState } from 'react';
import { FolderOpen, Plus, Trash2, Upload, ArrowRight } from 'lucide-react';
import { NavSection, SplintProject, WorkerStatus } from '../types/studio';
import { detectBrowserHardware, formatBytes, formatShortTime } from '../engine/format';
import { SplintLogo } from '../components/SplintLogo';

interface HomeViewProps {
  projects: SplintProject[];
  activeProjectId: string | null;
  workerStatus: WorkerStatus;
  onOpenProject: (id: string, target?: NavSection) => void;
  onDeleteProject: (id: string) => void;
  onCreateNew: () => void;
  onQuickImport: (files: FileList | File[]) => void;
  onNavigate: (section: NavSection) => void;
}

export function HomeView({
  projects,
  activeProjectId,
  workerStatus,
  onOpenProject,
  onDeleteProject,
  onCreateNew,
  onQuickImport,
  onNavigate,
}: HomeViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const hw = detectBrowserHardware();

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      onQuickImport(e.dataTransfer.files);
    }
  };

  return (
    <div className="mx-auto max-w-[1240px] space-y-8 p-6 lg:p-8">
      {/* Studio Hero Banner */}
      <section className="relative overflow-hidden rounded-xl border border-hairline bg-charcoal">
        <div className="relative h-[260px] w-full overflow-hidden">
          <img
            src="/src/assets/images/studio_mastering_banner_1798712610185.jpg"
            alt="Dark mastering recording studio console with electric blue edge lighting"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#18070e]/95 via-[#220a14]/78 to-[#0f293b]/52" />
          <div className="absolute inset-0 flex flex-col justify-between p-8">
            <div className="flex items-center gap-3">
              <SplintLogo size={32} />
              <span className="text-[12px] font-medium tracking-wide text-accent-cyan">
                Splint Deconstruction AI
              </span>
            </div>

            <div className="max-w-2xl space-y-3">
              <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-primary sm:text-4xl [text-wrap:balance]">
                Deconstruct Every Sound. Control Every Layer.
              </h1>
              <p className="text-[15px] leading-relaxed text-ink-secondary">
                Full-featured stem separation DAW built for real waveform editing, STFT spectral separation,
                synchronized multitrack mixing, and modular neural extraction.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={() => fileRef.current?.click()}
                  className="glass-btn flex items-center gap-2 rounded-md px-4 py-2 text-[13px] font-medium transition-colors whitespace-nowrap"
                >
                  <Upload size={14} />
                  <span>Import &amp; Split Song</span>
                </button>
                <button
                  onClick={onCreateNew}
                  className="flex items-center gap-2 rounded-md border border-maroon-bright/50 bg-maroon-deep/65 px-4 py-2 text-[13px] font-medium text-[#ffe4ea] hover:bg-maroon-mid/80 transition-colors whitespace-nowrap"
                >
                  <Plus size={14} />
                  <span>New Session</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="audio/*,.wav,.aiff,.aif,.flac,.mp3,.m4a,.aac,.ogg"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) onQuickImport(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Drop Zone + Hardware Summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click();
          }}
          className={`lg:col-span-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-8 text-center transition-colors ${
            dragging
              ? 'border-accent-cyan bg-accent-cyan/5'
              : 'border-hairline-strong bg-charcoal hover:border-accent-blue/60 hover:bg-graphite'
          }`}
        >
          <Upload size={22} className={dragging ? 'text-accent-cyan' : 'text-ink-muted'} />
          <p className="mt-3 text-[15px] font-medium text-ink-primary">
            Drop audio files to start a new session
          </p>
          <p className="mt-1 text-[13px] text-ink-secondary">
            WAV · AIFF · FLAC · MP3 · M4A · AAC · OGG — stored locally in full quality via IndexedDB
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-hairline bg-charcoal p-5">
          <div>
            <h2 className="text-[14px] font-semibold text-ink-primary">Workstation Environment</h2>
            <dl className="mt-4 space-y-2.5 text-[13px]">
              <div className="flex justify-between gap-2 border-b border-hairline pb-2">
                <dt className="text-ink-muted">Operating System</dt>
                <dd className="font-mono text-ink-primary tabular-nums">{hw.os}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-hairline pb-2">
                <dt className="text-ink-muted">CPU Logical Cores</dt>
                <dd className="font-mono text-ink-primary tabular-nums">{hw.cpuThreads || 'Unknown'}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-hairline pb-2">
                <dt className="text-ink-muted">Audio Engine</dt>
                <dd className="font-mono text-ink-primary">{hw.hasWebAudio ? 'Web Audio API' : 'Unavailable'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Neural Worker</dt>
                <dd className={`font-medium ${workerStatus.connected ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {workerStatus.connected ? 'PyTorch Ready' : 'Not Connected'}
                </dd>
              </div>
            </dl>
          </div>
          <button
            onClick={() => onNavigate('models')}
            className="mt-4 flex items-center justify-between text-[12px] font-medium text-accent-blue hover:text-blue-400 transition-colors"
          >
            <span>Open Model Manager &amp; Worker Setup</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {/* Recent Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-hairline pb-3">
          <h2 className="font-display text-[18px] font-semibold text-ink-primary">Recent Sessions</h2>
          <span className="font-mono text-[12px] text-ink-muted tabular-nums">
            {projects.length} {projects.length === 1 ? 'session' : 'sessions'}
          </span>
        </div>

        {projects.length === 0 ? (
          <div className="rounded-xl border border-hairline bg-charcoal p-10 text-center">
            <FolderOpen size={24} className="mx-auto text-ink-muted" />
            <p className="mt-3 text-[14px] font-medium text-ink-primary">No local sessions yet</p>
            <p className="mt-1 text-[13px] text-ink-secondary">
              Import a real WAV, FLAC, AIFF, or MP3 file to inspect its waveform, run DSP analysis, and build your multitrack project.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-charcoal">
            {projects.map((proj) => {
              const primary = proj.tracks.find((t) => t.origin === 'original_import') || proj.tracks[0];
              const isActive = proj.id === activeProjectId;
              const totalSize = proj.tracks.reduce((sum, t) => sum + (t.metadata.fileSizeBytes || 0), 0);
              return (
                <div
                  key={proj.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-graphite transition-colors"
                >
                  <button
                    onClick={() => onOpenProject(proj.id, 'multitrack')}
                    className="flex min-w-0 flex-1 flex-col text-left"
                  >
                    <span className="truncate text-[14px] font-semibold text-ink-primary">
                      {proj.name}
                      {isActive && <span className="ml-2 text-[11px] font-normal text-accent-cyan">Active</span>}
                    </span>
                    <span className="mt-0.5 text-[12px] text-ink-muted tabular-nums">
                      {proj.tracks.length} {proj.tracks.length === 1 ? 'track' : 'tracks'}
                      {primary ? ` · ${formatShortTime(primary.metadata.durationSec)} · ${(primary.metadata.sampleRate / 1000).toFixed(1)} kHz` : ''}
                      {totalSize > 0 ? ` · ${formatBytes(totalSize)}` : ''}
                      {proj.analysis ? ` · ${Math.round(proj.analysis.bpm)} BPM · ${proj.analysis.key} ${proj.analysis.scale}` : ''}
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      onClick={() => onOpenProject(proj.id, 'multitrack')}
                      className="rounded-md border border-hairline-strong bg-graphite px-3 py-1.5 text-[12px] font-medium text-ink-primary hover:bg-slate-panel transition-colors whitespace-nowrap"
                    >
                      Open Studio
                    </button>
                    <button
                      onClick={() => onDeleteProject(proj.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-red-500/10 hover:text-red-400 transition-colors"
                      title="Delete session"
                      aria-label={`Delete ${proj.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Architecture Readiness Row */}
      <section className="grid gap-4 border-t border-hairline pt-6 sm:grid-cols-3 text-[13px]">
        <div>
          <h3 className="font-semibold text-ink-primary">Available Now in Browser</h3>
          <p className="mt-1 text-ink-secondary leading-relaxed">
            Real audio decoding, lossless header bit-depth reading, waveform canvas, STFT spectrogram, BPM/key/transient DSP analysis, Mid/Side matrix, synchronized Web Audio multitrack mixer, and 16/24/32-bit WAV + MIDI export.
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-ink-primary">AI Planning via Server</h3>
          <p className="mt-1 text-ink-secondary leading-relaxed">
            SPLINT AI parses natural-language extraction instructions against the real model registry using text metadata only — your recordings are never uploaded to language models.
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-ink-primary">Awaiting Native Worker</h3>
          <p className="mt-1 text-ink-secondary leading-relaxed">
            Neural stem separation (HTDemucs, BS-RoFormer, MDX-Net, DrumSep), CUDA/MPS acceleration, and FLAC/AIFF/MP3 encoding plug into the included Python FastAPI worker and Tauri 2 desktop architecture.
          </p>
        </div>
      </section>
    </div>
  );
}
