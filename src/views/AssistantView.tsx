import { useEffect, useRef, useState } from 'react';
import { Send, Layers, ShieldCheck, AlertCircle } from 'lucide-react';
import {
  AssistantMessage,
  AssistantPipelineStep,
  SpectralSelection,
  SplintProject,
  WorkerStatus,
} from '../types/studio';
import { formatHz, formatTimecode, makeId } from '../engine/format';

interface AssistantViewProps {
  project: SplintProject | null;
  fallbackMessages?: AssistantMessage[];
  workerStatus: WorkerStatus;
  selectedRegion: SpectralSelection | null;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  onAppendMessage: (msg: AssistantMessage) => void;
  onQueuePlannedStep: (step: AssistantPipelineStep) => Promise<void>;
}

const EXAMPLE_PROMPTS = [
  'Extract only the kick drum.',
  'Remove the lead vocal while preserving the backing vocals.',
  'Extract the piano without the strings.',
  'Separate the sub-bass from the synth bass.',
  'Find the reverb tails in the mix.',
  'Split center vocals and kick from wide stereo instruments.',
];

export function AssistantView({
  project,
  fallbackMessages = [],
  workerStatus,
  selectedRegion,
  pendingPrompt,
  onConsumePendingPrompt,
  onAppendMessage,
  onQueuePlannedStep,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const messages = project ? project.assistantHistory : fallbackMessages;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    if (pendingPrompt) {
      setInput(pendingPrompt);
      onConsumePendingPrompt();
    }
  }, [pendingPrompt, onConsumePendingPrompt]);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg: AssistantMessage = {
      id: makeId('msg'),
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    onAppendMessage(userMsg);
    setInput('');
    setLoading(true);

    try {
      const primary = project?.tracks.find((t) => t.origin === 'original_import') || project?.tracks[0];
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          context: {
            projectName: project?.name ?? 'Untitled Session',
            hasAudio: Boolean(primary),
            durationSec: primary?.metadata.durationSec ?? null,
            sampleRate: primary?.metadata.sampleRate ?? null,
            bpm: project?.analysis?.userOverrides?.bpm ?? project?.analysis?.bpm ?? null,
            keySignature: project?.analysis
              ? `${project.analysis.userOverrides?.key ?? project.analysis.key} ${
                  project.analysis.userOverrides?.scale ?? project.analysis.scale
                }`
              : null,
            existingTracks: project?.tracks.map((t) => `${t.name} (${t.origin})`) ?? [],
            selectedSpectralRegion: selectedRegion,
            workerConnected: workerStatus.connected,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        onAppendMessage({
          id: makeId('msg'),
          role: 'assistant',
          text: data.error || 'SPLINT AI planning request failed.',
          createdAt: new Date().toISOString(),
          error: true,
        });
        return;
      }

      onAppendMessage({
        id: makeId('msg'),
        role: 'assistant',
        text: data.reply,
        createdAt: new Date().toISOString(),
        feasibility: data.feasibility,
        clarifyingQuestion: data.clarifyingQuestion || undefined,
        recommendedPipeline: Array.isArray(data.recommendedPipeline) ? data.recommendedPipeline : [],
        confidenceNote: data.confidenceNote,
        suggestedFollowUps: Array.isArray(data.suggestedFollowUps) ? data.suggestedFollowUps : [],
      });
    } catch {
      onAppendMessage({
        id: makeId('msg'),
        role: 'assistant',
        text: 'Could not reach the server-side SPLINT AI planner endpoint.',
        createdAt: new Date().toISOString(),
        error: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-[1040px] flex-col p-6 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-ink-primary">
            SPLINT AI Audio Assistant
          </h1>
          <p className="text-[12px] text-ink-secondary">
            Natural-language deconstruction planner backed by real model capabilities and recursive pipelines.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
          <ShieldCheck size={14} className="text-accent-cyan" />
          <span>Audio stays local — text metadata only</span>
        </div>
      </div>

      {selectedRegion && (
        <div className="rounded-lg border border-accent-cyan/30 bg-accent-cyan/8 px-3.5 py-2 text-[12px] font-mono text-accent-cyan tabular-nums">
          Spectral context attached: {formatTimecode(selectedRegion.startSec)}–{formatTimecode(selectedRegion.endSec)} · {formatHz(selectedRegion.lowHz)}–{formatHz(selectedRegion.highHz)}
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        {messages.length === 0 ? (
          <div className="space-y-5 rounded-xl border border-hairline bg-charcoal p-6">
            <div>
              <h2 className="text-[15px] font-semibold text-ink-primary">
                Describe the sound or layer you want to extract
              </h2>
              <p className="mt-1 text-[13px] text-ink-secondary">
                SPLINT AI maps your request to exact models (HTDemucs, BS-RoFormer, DrumSep, Karaoke RoFormer, or built-in Mid/Side DSP) and honestly explains feasibility, bleed, and hardware requirements.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex}
                  onClick={() => void sendPrompt(ex)}
                  className="rounded-lg border border-hairline bg-obsidian px-3.5 py-2.5 text-left text-[13px] text-ink-secondary hover:border-accent-blue hover:text-ink-primary transition-colors"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl border p-4 text-[13px] ${
                msg.role === 'user'
                  ? 'ml-auto max-w-[78%] border-accent-blue/40 bg-accent-blue/10 text-ink-primary'
                  : msg.error
                    ? 'border-red-500/40 bg-red-500/10 text-red-200'
                    : 'max-w-[92%] border-hairline bg-charcoal text-ink-primary'
              }`}
            >
              {msg.error && (
                <div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-red-300">
                  <AlertCircle size={14} />
                  <span>Assistant Notice</span>
                </div>
              )}

              <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>

              {msg.feasibility && (
                <p className="mt-2 font-mono text-[11px] text-ink-muted">
                  Feasibility:{' '}
                  <span
                    className={
                      msg.feasibility === 'feasible'
                        ? 'text-emerald-400'
                        : msg.feasibility === 'requires_worker'
                          ? 'text-amber-400'
                          : 'text-ink-secondary'
                    }
                  >
                    {msg.feasibility === 'requires_worker'
                      ? 'Requires Local Python/PyTorch Worker'
                      : msg.feasibility}
                  </span>
                </p>
              )}

              {msg.clarifyingQuestion && (
                <p className="mt-2 rounded-md border border-hairline bg-obsidian px-3 py-2 text-[12px] text-accent-cyan">
                  Clarification needed: {msg.clarifyingQuestion}
                </p>
              )}

              {msg.recommendedPipeline && msg.recommendedPipeline.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-hairline pt-3">
                  <p className="text-[11px] font-semibold text-ink-secondary">Recommended Extraction Pipeline</p>
                  {msg.recommendedPipeline.map((step) => (
                    <div
                      key={`${msg.id}-${step.stage}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-obsidian p-3 text-[12px]"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-medium text-ink-primary">
                          Stage {step.stage}: {step.sourceParent} → {step.targetElement}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {step.modelName} · {step.profile} · {step.notes}
                        </p>
                      </div>
                      {project && project.tracks.length > 0 && (
                        <button
                          onClick={() => void onQueuePlannedStep(step)}
                          className="flex items-center gap-1 rounded-md border border-hairline-strong bg-graphite px-2.5 py-1.5 text-[11px] font-medium text-ink-primary hover:bg-slate-panel whitespace-nowrap"
                        >
                          <Layers size={11} />
                          <span>{step.modelId === 'dsp-mid-side' ? 'Run Now' : 'Queue Step'}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {msg.confidenceNote && (
                <p className="mt-3 text-[11px] text-ink-muted">{msg.confidenceNote}</p>
              )}

              {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {msg.suggestedFollowUps.map((fu) => (
                    <button
                      key={fu}
                      onClick={() => void sendPrompt(fu)}
                      className="rounded border border-hairline bg-obsidian px-2.5 py-1 text-[11px] text-ink-secondary hover:border-accent-blue hover:text-ink-primary"
                    >
                      {fu}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="max-w-[70%] rounded-xl border border-hairline bg-charcoal p-4 text-[13px] text-ink-secondary">
            Analyzing request against the model registry…
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="flex items-center gap-2 border-t border-hairline pt-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. Isolate the backing harmonies from the vocal stem…"
          className="flex-1 rounded-md border border-hairline-strong bg-charcoal px-3.5 py-2.5 text-[13px] text-ink-primary placeholder:text-ink-muted focus:border-accent-blue focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="glass-btn flex items-center gap-1.5 rounded-md px-4 py-2.5 text-[13px] font-medium disabled:opacity-45 transition-colors whitespace-nowrap"
        >
          <Send size={14} />
          <span>Plan</span>
        </button>
      </form>
    </div>
  );
}
