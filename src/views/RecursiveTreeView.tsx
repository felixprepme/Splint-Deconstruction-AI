import { GitBranch, Layers, Volume2, VolumeX } from 'lucide-react';
import { AudioTrackRecord, ExtractionNode, NavSection, SplintProject } from '../types/studio';
import { formatShortTime } from '../engine/format';

interface RecursiveTreeViewProps {
  project: SplintProject | null;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onOpenInStudio: (section: NavSection) => void;
  onImportClick: () => void;
}

export function RecursiveTreeView({
  project,
  onToggleMute,
  onToggleSolo,
  onOpenInStudio,
  onImportClick,
}: RecursiveTreeViewProps) {
  if (!project || project.tracks.length === 0) {
    return (
      <div className="mx-auto max-w-2xl p-12 text-center">
        <h1 className="font-display text-xl font-semibold text-ink-primary">Recursive Extraction Tree</h1>
        <p className="mt-2 text-[14px] text-ink-secondary">
          Import a recording to visualize its lineage as stems, sub-stems, and Mid/Side layers are extracted recursively.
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

  const nodes = project.extractionTree;
  const trackMap = new Map<string, AudioTrackRecord>();
  project.tracks.forEach((t) => trackMap.set(t.id, t));

  const renderNode = (node: ExtractionNode, depth: number) => {
    const track = trackMap.get(node.trackId);
    const children = nodes.filter((n) => n.parentNodeId === node.id);

    return (
      <div key={node.id} className={depth > 0 ? 'ml-7 mt-2.5 border-l border-hairline-strong pl-5' : ''}>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-hairline bg-charcoal p-4 hover:border-hairline-strong transition-colors">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: track?.color ?? '#64748b' }}
              />
              <span className="truncate text-[14px] font-semibold text-ink-primary">{node.label}</span>
              <span className="font-mono text-[11px] text-ink-muted">
                {depth === 0 ? 'Root Source' : `Depth ${depth}`}
              </span>
            </div>
            <p className="text-[12px] text-ink-secondary">
              {node.modelName} · {node.method}
              {node.profile ? ` · ${node.profile.replace('_', ' ')}` : ''}
              {track ? ` · ${formatShortTime(track.metadata.durationSec)} · ${(track.metadata.sampleRate / 1000).toFixed(1)} kHz` : ''}
            </p>
            <p className="text-[11px] text-ink-muted">{node.confidenceNote}</p>
          </div>

          {track && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                onClick={() => onToggleMute(track.id)}
                className={`flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
                  track.mute
                    ? 'bg-red-500/20 text-red-300'
                    : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {track.mute ? <VolumeX size={12} /> : <Volume2 size={12} />}
                <span>M</span>
              </button>
              <button
                onClick={() => onToggleSolo(track.id)}
                className={`h-7 rounded px-2.5 text-[11px] font-medium transition-colors ${
                  track.solo
                    ? 'bg-amber-500/25 text-amber-200'
                    : 'bg-graphite text-ink-secondary hover:text-ink-primary'
                }`}
              >
                S
              </button>
              <button
                onClick={() => onOpenInStudio('separation')}
                className="flex h-7 items-center gap-1 rounded border border-hairline-strong bg-obsidian px-2.5 text-[11px] font-medium text-ink-primary hover:bg-slate-panel"
              >
                <Layers size={11} />
                <span>Decompose</span>
              </button>
            </div>
          )}
        </div>

        {children.length > 0 && (
          <div className="mt-1">{children.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  const roots = nodes.filter((n) => !n.parentNodeId || !nodes.some((p) => p.id === n.parentNodeId));

  return (
    <div className="mx-auto max-w-[1160px] space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
            Recursive Extraction Tree
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Every derived stem links to its exact parent source, model, processing settings, and quality note.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[12px] text-ink-muted tabular-nums">
          <GitBranch size={14} />
          <span>{nodes.length} lineage nodes</span>
        </div>
      </div>

      <div className="space-y-4">
        {roots.map((root) => renderNode(root, 0))}
      </div>
    </div>
  );
}
