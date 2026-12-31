import { useEffect, useRef } from 'react';
import { Layers } from 'lucide-react';
import { NavSection, SplintProject } from '../types/studio';
import { formatShortTime } from '../engine/format';

interface VocalStudioViewProps {
  project: SplintProject | null;
  currentTimeSec: number;
  onSeek: (timeSec: number) => void;
  onNavigate: (section: NavSection) => void;
  onImportClick: () => void;
}

export function VocalStudioView({
  project,
  currentTimeSec,
  onSeek,
  onNavigate,
  onImportClick,
}: VocalStudioViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frames = project?.analysis?.vocalFrames ?? [];
  const primary = project?.tracks.find((t) => t.origin === 'original_import') || project?.tracks[0];
  const duration = primary?.metadata.durationSec ?? 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || frames.length === 0 || duration <= 0) return;
    const width = Math.max(320, canvas.parentElement?.clientWidth ?? 800);
    const height = 220;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Horizontal pitch guide lines (100, 200, 400 Hz)
    const minP = 70;
    const maxP = 650;
    ctx.font = '10px "JetBrains Mono", monospace';
    for (const hz of [110, 220, 440]) {
      const frac = (hz - minP) / (maxP - minP);
      const y = height - frac * (height - 24) - 12;
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(155,163,181,0.7)';
      ctx.fillText(`${hz} Hz`, 8, y - 4);
    }

    // Mid-band energy envelope
    ctx.fillStyle = 'rgba(6, 182, 212, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (const f of frames) {
      const x = (f.timeSec / duration) * width;
      const y = height - f.energy * (height - 28);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Detected pitch contour points
    ctx.fillStyle = '#22d3ee';
    for (const f of frames) {
      if (!f.voiced || !f.pitchHz) continue;
      const x = (f.timeSec / duration) * width;
      const clamped = Math.max(minP, Math.min(maxP, f.pitchHz));
      const y = height - ((clamped - minP) / (maxP - minP)) * (height - 24) - 12;
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }

    // Playhead
    const px = (currentTimeSec / duration) * width;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();
  }, [frames, duration, currentTimeSec]);

  if (!project || !primary) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">Vocal Studio</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import an audio recording or an isolated vocal stem to inspect vocal-band energy and estimated fundamental pitch contour.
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

  const voicedCount = frames.filter((f) => f.voiced).length;
  const voicedPct = frames.length > 0 ? Math.round((voicedCount / frames.length) * 100) : 0;
  const pitches = frames.map((f) => f.pitchHz).filter((p): p is number => p !== null);
  const avgPitch = pitches.length > 0 ? Math.round(pitches.reduce((a, b) => a + b, 0) / pitches.length) : null;

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
            Vocal Studio
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Real 250 Hz–3.6 kHz energy contour and autocorrelation pitch trace for {primary.name}.
          </p>
        </div>
        <button
          onClick={() => onNavigate('separation')}
          className="flex items-center gap-1.5 rounded-md border border-hairline-strong bg-graphite px-3.5 py-2 text-[12px] font-medium text-ink-primary hover:bg-slate-panel"
        >
          <Layers size={13} />
          <span>Open Vocal Separation</span>
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 text-[13px]">
        <div className="rounded-xl border border-hairline bg-charcoal p-4">
          <p className="text-[11px] text-ink-muted">Vocal-Band Activity</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink-primary tabular-nums">{voicedPct}%</p>
          <p className="mt-1 text-[11px] text-ink-muted">Frames with dominant 250 Hz–3.6 kHz coherence</p>
        </div>
        <div className="rounded-xl border border-hairline bg-charcoal p-4">
          <p className="text-[11px] text-ink-muted">Mean Fundamental Pitch</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink-primary tabular-nums">
            {avgPitch ? `${avgPitch} Hz` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted">Most accurate on an isolated vocal stem</p>
        </div>
        <div className="rounded-xl border border-hairline bg-charcoal p-4">
          <p className="text-[11px] text-ink-muted">Analysis Frames</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink-primary tabular-nums">{frames.length}</p>
          <p className="mt-1 text-[11px] text-ink-muted">0.1s resolution · {formatShortTime(duration)}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-hairline bg-obsidian p-2">
        <canvas
          ref={canvasRef}
          onClick={(e) => {
            if (!duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            onSeek(frac * duration);
          }}
          className="block w-full cursor-crosshair"
        />
      </div>

      <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-3 text-[13px]">
        <h2 className="font-semibold text-ink-primary">Neural Vocal Decomposition Targets</h2>
        <p className="text-ink-secondary">
          Isolating Lead Vocal vs Backing Harmonies, Doubles, Ad-libs, Breaths, Reverb Tails, and word-level transcription requires dedicated neural checkpoints (<code className="font-mono text-ink-primary">BS-RoFormer</code> + <code className="font-mono text-ink-primary">Mel-Band RoFormer Karaoke</code> + Whisper/transcribe backend) connected via the local Python worker. This browser view strictly reports measured mid-band activity rather than fabricating isolated vocal layers.
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-ink-muted pt-1">
          <span>Lead Vocal</span>
          <span>·</span>
          <span>Backing Vocals</span>
          <span>·</span>
          <span>Harmonies</span>
          <span>·</span>
          <span>Doubles</span>
          <span>·</span>
          <span>Ad-libs</span>
          <span>·</span>
          <span>Breaths</span>
          <span>·</span>
          <span>Reverb Tail</span>
        </div>
      </section>
    </div>
  );
}
