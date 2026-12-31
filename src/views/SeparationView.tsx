import { useRef, useState } from 'react';
import { AlertTriangle, Cpu, Layers, SplitSquareHorizontal, Upload } from 'lucide-react';
import {
  NavSection,
  ProcessingProfile,
  SplintProject,
  WorkerStatus,
} from '../types/studio';
import {
  DECOMPOSITION_HIERARCHY,
  MODEL_REGISTRY,
  PROCESSING_PROFILES,
} from '../engine/modelRegistry';

import { BrowserSplitMode } from '../engine/stemSeparator';

interface SeparationViewProps {
  project: SplintProject | null;
  workerStatus: WorkerStatus;
  defaultProfile: ProcessingProfile;
  separationBusy: boolean;
  separationProgress: { pct: number; stage: string } | null;
  onRunNeuralJob: (params: {
    parentTrackId: string;
    modelId: string;
    profile: ProcessingProfile;
    targetStems: string[];
  }) => Promise<void>;
  onRunBrowserSplit: (parentTrackId: string, mode: BrowserSplitMode) => Promise<void>;
  onImportStems: (files: FileList | File[]) => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onImportClick: () => void;
}

export function SeparationView({
  project,
  workerStatus,
  defaultProfile,
  separationBusy,
  separationProgress,
  onRunNeuralJob,
  onRunBrowserSplit,
  onImportStems,
  onNavigate,
  onImportClick,
}: SeparationViewProps) {
  const [selectedParentId, setSelectedParentId] = useState<string>(
    project?.tracks[0]?.id ?? ''
  );
  const [selectedModelId, setSelectedModelId] = useState<string>('htdemucs-6s');
  const [profile, setProfile] = useState<ProcessingProfile>(defaultProfile);
  const [selectedStems, setSelectedStems] = useState<string[]>([
    'vocals',
    'drums',
    'bass',
    'guitar',
    'piano',
    'other',
  ]);
  const [busy, setBusy] = useState(false);
  const stemInputRef = useRef<HTMLInputElement | null>(null);

  if (!project || project.tracks.length === 0) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">No Session Audio Loaded</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import a recording first to configure stem separation models, recursive parent tracks, or Mid/Side stereo extraction.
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

  const activeParentId =
    project.tracks.some((t) => t.id === selectedParentId)
      ? selectedParentId
      : project.tracks[0].id;
  const activeParent = project.tracks.find((t) => t.id === activeParentId)!;
  const selectedModel = MODEL_REGISTRY.find((m) => m.id === selectedModelId) ?? MODEL_REGISTRY[0];
  const neuralModels = MODEL_REGISTRY.filter((m) => m.runtime === 'python_pytorch');

  const alreadyRanSameModel = project.jobs.some(
    (j) =>
      j.parentTrackId === activeParentId &&
      j.modelId === selectedModel.id &&
      j.status === 'completed'
  );

  const toggleStem = (stem: string) => {
    setSelectedStems((prev) =>
      prev.includes(stem) ? prev.filter((s) => s !== stem) : [...prev, stem]
    );
  };

  const handleModelChange = (id: string) => {
    setSelectedModelId(id);
    const mod = MODEL_REGISTRY.find((m) => m.id === id);
    if (mod) {
      setSelectedStems([...mod.supportedSources]);
    }
  };

  const handleRun = async () => {
    setBusy(true);
    try {
      await onRunNeuralJob({
        parentTrackId: activeParentId,
        modelId: selectedModel.id,
        profile,
        targetStems: selectedStems,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBrowserSplit = async (mode: BrowserSplitMode) => {
    setBusy(true);
    try {
      await onRunBrowserSplit(activeParentId, mode);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
            Stem Separation &amp; Orchestration
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Configure real neural models for primary or recursive stem separation. Zero fake AI outputs.
          </p>
        </div>
        <button
          onClick={() => stemInputRef.current?.click()}
          className="flex items-center gap-1.5 rounded-md border border-hairline-strong bg-graphite px-3.5 py-2 text-[12px] font-medium text-ink-primary hover:bg-slate-panel"
        >
          <Upload size={13} />
          <span>Import Pre-Separated Stems</span>
          <input
            ref={stemInputRef}
            type="file"
            accept="audio/*,.wav,.aiff,.aif,.flac,.mp3,.m4a,.aac,.ogg"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void onImportStems(e.target.files);
              e.target.value = '';
            }}
          />
        </button>
      </div>

      {/* Honest Worker Connection Notice */}
      {!workerStatus.connected && (
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-amber-500/35 bg-amber-500/8 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-400" />
            <div className="space-y-1 text-[13px]">
              <p className="font-semibold text-amber-200">
                Local Python/PyTorch separation worker is not connected
              </p>
              <p className="text-ink-secondary max-w-3xl">
                Neural models (HTDemucs, BS-RoFormer, MDX-Net, DrumSep) require a real PyTorch backend running locally via{' '}
                <code className="font-mono text-[12px] text-ink-primary">SPLINT_WORKER_URL</code>. This browser preview refuses to simulate AI separation or substitute EQ filters as stems. You can queue real job plans below, run the deterministic non-AI Mid/Side stereo split immediately, or import external stems into the multitrack studio.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('models')}
            className="rounded-md border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[12px] font-medium text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
          >
            Worker Setup Guide
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Parent + Model Config */}
        <div className="lg:col-span-2 space-y-5 rounded-xl border border-hairline bg-charcoal p-6">
          <div>
            <label htmlFor="parent-track" className="block text-[12px] font-medium text-ink-secondary">
              Source / Parent Track (Recursive Input)
            </label>
            <select
              id="parent-track"
              value={activeParentId}
              onChange={(e) => setSelectedParentId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-hairline-strong bg-obsidian px-3 py-2 text-[13px] text-ink-primary focus:border-accent-blue focus:outline-none"
            >
              {project.tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.origin === 'original_import' ? 'Original Mix' : t.extractionMethod}) — {(t.metadata.sampleRate / 1000).toFixed(1)} kHz
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            <p className="text-[12px] font-medium text-ink-secondary">Neural Model Selection</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {neuralModels.map((mod) => {
                const selected = mod.id === selectedModelId;
                return (
                  <button
                    key={mod.id}
                    onClick={() => handleModelChange(mod.id)}
                    className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors ${
                      selected
                        ? 'border-accent-blue bg-accent-blue/10'
                        : 'border-hairline bg-obsidian hover:border-hairline-strong'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink-primary">{mod.name}</span>
                      <span className="font-mono text-[10px] text-ink-muted">{mod.family}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {mod.supportedSources.join(' · ')}
                    </p>
                    <p className="mt-1.5 text-[11px] text-ink-secondary">
                      {mod.processingSpeed} · {mod.license} · {(mod.sampleRateHz / 1000).toFixed(1)} kHz
                      {mod.parentConstraint ? ` · Best on ${mod.parentConstraint} stem` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[12px] font-medium text-ink-secondary">Target Output Stems</p>
            <div className="flex flex-wrap gap-2">
              {selectedModel.supportedSources.map((stem) => {
                const active = selectedStems.includes(stem);
                return (
                  <button
                    key={stem}
                    onClick={() => toggleStem(stem)}
                    className={`rounded-md border px-3 py-1.5 text-[12px] font-medium capitalize transition-colors ${
                      active
                        ? 'border-accent-cyan bg-accent-cyan/15 text-accent-cyan'
                        : 'border-hairline bg-obsidian text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {stem.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[12px] font-medium text-ink-secondary">Processing Profile</p>
            <div className="grid gap-2 sm:grid-cols-4">
              {(Object.keys(PROCESSING_PROFILES) as ProcessingProfile[]).map((key) => {
                const p = PROCESSING_PROFILES[key];
                const active = profile === key;
                return (
                  <button
                    key={key}
                    onClick={() => setProfile(key)}
                    className={`rounded-md border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-accent-blue bg-slate-panel text-ink-primary'
                        : 'border-hairline bg-obsidian text-ink-secondary hover:border-hairline-strong'
                    }`}
                  >
                    <span className="block text-[12px] font-semibold">{p.label}</span>
                    <span className="mt-0.5 block font-mono text-[10px] text-ink-muted">
                      {Math.round(p.overlap * 100)}% overlap · {p.shifts} shifts
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {alreadyRanSameModel && (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
              History warning: {selectedModel.name} was already executed on {activeParent.name}. Consider a recursive specialist model or different profile.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
            <span className="text-[12px] text-ink-muted">
              Chunking: {PROCESSING_PROFILES[profile].chunkSeconds}s window ·{' '}
              {selectedModel.requiredHardware}
            </span>
            <button
              onClick={handleRun}
              disabled={busy || selectedStems.length === 0}
              className="glass-btn flex items-center gap-2 rounded-md px-4 py-2 text-[13px] font-medium disabled:opacity-45 transition-colors"
            >
              <Layers size={14} />
              <span>
                {workerStatus.connected
                  ? 'Run Neural Separation'
                  : 'Queue Job Plan (Worker Required)'}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Built-in Real DSP Stem Separation + Job Log */}
        <div className="space-y-5">
          <div className="glass-panel rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <SplitSquareHorizontal size={16} className="text-accent-cyan" />
              <h2 className="text-[14px] font-semibold text-ink-primary">
                Clean Browser DSP Stem Split
              </h2>
            </div>
            <p className="text-[12px] leading-relaxed text-ink-secondary">
              Uses <strong>zero-phase Linkwitz-Riley (LR4)</strong> time-domain crossovers, an invertible <strong>Mid / Side</strong> matrix, and <strong>4096-pt 2D-smoothed Wiener HPSS</strong> to avoid robotic musical noise. For 100% isolated dry vocals or drums with zero bleed, run the connected <strong>PyTorch Demucs / BS-RoFormer worker</strong> on the left.
            </p>
            <div className="space-y-2 pt-1">
              <button
                onClick={() => void handleBrowserSplit('full_6')}
                disabled={busy || separationBusy}
                className="glass-btn w-full rounded-md px-3 py-2 text-[12px] font-semibold disabled:opacity-40 transition-colors"
              >
                Split into 6 Clean DSP Stems (LR4 + HPSS + M/S)
              </button>
              <button
                onClick={() => void handleBrowserSplit('core_4')}
                disabled={busy || separationBusy}
                className="w-full rounded-md border border-maroon-bright/45 bg-maroon-deep/65 px-3 py-2 text-[12px] font-medium text-[#ffe4ea] hover:bg-maroon-mid/80 disabled:opacity-40 transition-colors"
              >
                Split into 4 Clean DSP Stems (Vocals / Drums / Bass / Wide)
              </button>
              <button
                onClick={() => void handleBrowserSplit('mid_side')}
                disabled={busy || separationBusy || activeParent.metadata.channels < 2}
                className="w-full rounded-md border border-hairline-strong bg-obsidian/80 px-3 py-1.5 text-[12px] font-medium text-ink-secondary hover:text-ink-primary disabled:opacity-40 transition-colors"
              >
                Exact Mid / Side Matrix (Zero Artifacts · L+R / L-R)
              </button>
            </div>
            {separationProgress && (
              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-[11px] font-mono text-accent-cyan tabular-nums">
                  <span>{separationProgress.stage}</span>
                  <span>{separationProgress.pct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-obsidian">
                  <div
                    className="h-full bg-gradient-to-r from-maroon-bright via-accent-blue to-accent-cyan transition-[width] duration-150"
                    style={{ width: `${separationProgress.pct}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-hairline bg-charcoal p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-ink-primary">Separation Queue</h2>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {project.jobs.length}
              </span>
            </div>
            {project.jobs.length === 0 ? (
              <p className="text-[12px] text-ink-muted">No neural jobs submitted in this session yet.</p>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto">
                {project.jobs.map((job) => (
                  <div key={job.id} className="rounded-md border border-hairline bg-obsidian p-3 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink-primary">{job.modelName}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          job.status === 'completed'
                            ? 'text-emerald-400'
                            : job.status === 'blocked_no_worker'
                              ? 'text-amber-400'
                              : 'text-ink-muted'
                        }`}
                      >
                        {job.status === 'blocked_no_worker' ? 'Awaiting Worker' : job.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-muted">{job.targetStems.join(', ')}</p>
                    <p className="mt-1 text-[11px] text-ink-secondary">{job.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recursive Decomposition Taxonomy Reference */}
      <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu size={15} className="text-ink-muted" />
            <h2 className="text-[15px] font-semibold text-ink-primary">Target Instrument Decomposition Map</h2>
          </div>
          <span className="text-[12px] text-ink-muted">
            Sub-stem targets awaiting specialist PyTorch checkpoints
          </span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-[12px]">
          {Object.entries(DECOMPOSITION_HIERARCHY).map(([group, items]) => (
            <div key={group} className="border-t border-hairline pt-2.5">
              <p className="font-semibold capitalize text-ink-primary">{group}</p>
              <p className="mt-1 leading-relaxed text-ink-secondary">{items.join(' · ')}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
