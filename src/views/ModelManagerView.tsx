import { RefreshCw, Server, Terminal } from 'lucide-react';
import { MODEL_REGISTRY } from '../engine/modelRegistry';
import { WorkerStatus } from '../types/studio';

interface ModelManagerViewProps {
  workerStatus: WorkerStatus;
  onRefreshWorker: () => Promise<void>;
  refreshing: boolean;
}

export function ModelManagerView({
  workerStatus,
  onRefreshWorker,
  refreshing,
}: ModelManagerViewProps) {
  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
            Model Manager &amp; Neural Worker
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Honest capabilities registry for source separation models and live Python/PyTorch worker diagnostics.
          </p>
        </div>
        <button
          onClick={() => void onRefreshWorker()}
          disabled={refreshing}
          className="flex items-center gap-1.5 rounded-md border border-hairline-strong bg-graphite px-3.5 py-2 text-[12px] font-medium text-ink-primary hover:bg-slate-panel"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          <span>Check Worker Status</span>
        </button>
      </div>

      {/* Live Worker Card */}
      <section className="grid gap-5 rounded-xl border border-hairline bg-charcoal p-5 lg:grid-cols-2">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Server size={16} className={workerStatus.connected ? 'text-emerald-400' : 'text-amber-400'} />
            <h2 className="text-[15px] font-semibold text-ink-primary">
              Local Python/PyTorch Worker:{' '}
              <span className={workerStatus.connected ? 'text-emerald-400' : 'text-amber-400'}>
                {workerStatus.connected ? 'Connected' : 'Disconnected'}
              </span>
            </h2>
          </div>
          <p className="text-[13px] text-ink-secondary">
            {workerStatus.connected
              ? `Connected to ${workerStatus.endpointLabel}`
              : workerStatus.reason || 'SPLINT_WORKER_URL is not configured.'}
          </p>
          {workerStatus.hardware && (
            <dl className="grid grid-cols-2 gap-2 pt-2 text-[12px]">
              <div>
                <dt className="text-ink-muted">OS / CPU</dt>
                <dd className="font-mono text-ink-primary">{workerStatus.hardware.os || workerStatus.hardware.cpu || '—'}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">GPU / VRAM</dt>
                <dd className="font-mono text-ink-primary">
                  {workerStatus.hardware.gpu || 'CPU fallback'}
                  {workerStatus.hardware.vramGb ? ` (${workerStatus.hardware.vramGb} GB)` : ''}
                </dd>
              </div>
            </dl>
          )}
        </div>

        <div className="rounded-lg border border-hairline bg-obsidian p-4 text-[12px] space-y-2">
          <div className="flex items-center gap-2 text-ink-primary font-medium">
            <Terminal size={14} className="text-accent-cyan" />
            <span>Connect Local GPU Worker (Included Blueprint)</span>
          </div>
          <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-ink-secondary">
{`pip install fastapi uvicorn python-multipart torch torchaudio demucs soundfile numpy
uvicorn native.python_worker.worker:app --host 127.0.0.1 --port 8765
# Then set SPLINT_WORKER_URL=http://127.0.0.1:8765`}
          </pre>
        </div>
      </section>

      {/* Model Registry Table */}
      <section className="overflow-hidden rounded-xl border border-hairline bg-charcoal">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-hairline bg-graphite text-[11px] font-medium text-ink-muted">
              <tr>
                <th className="px-4 py-3">Model</th>
                <th className="px-4 py-3">Family</th>
                <th className="px-4 py-3">Supported Sources</th>
                <th className="px-4 py-3">Sample Rate</th>
                <th className="px-4 py-3">License</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {MODEL_REGISTRY.map((mod) => {
                const isBuiltIn = mod.runtime === 'client_dsp';
                const installedInWorker = workerStatus.availableModels.includes(mod.id);
                return (
                  <tr key={mod.id} className="hover:bg-graphite/60">
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-semibold text-ink-primary">
                        {mod.name} <span className="font-mono text-[10px] text-ink-muted">v{mod.version}</span>
                      </p>
                      <p className="mt-1 max-w-md text-[11px] text-ink-muted">{mod.benchmarkSummary}</p>
                    </td>
                    <td className="px-4 py-3.5 align-top font-mono text-ink-secondary">{mod.family}</td>
                    <td className="px-4 py-3.5 align-top text-ink-secondary">
                      {mod.supportedSources.join(', ')}
                      {mod.parentConstraint && (
                        <span className="block text-[10px] text-accent-cyan">
                          Recursive child of: {mod.parentConstraint}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top font-mono text-ink-primary tabular-nums">
                      {mod.sampleRateHz === 0 ? 'Match source' : `${(mod.sampleRateHz / 1000).toFixed(1)} kHz`}
                    </td>
                    <td className="px-4 py-3.5 align-top text-ink-secondary">{mod.license}</td>
                    <td className="px-4 py-3.5 align-top whitespace-nowrap font-mono text-[11px]">
                      {isBuiltIn ? (
                        <span className="text-accent-cyan">Ready (Local DSP)</span>
                      ) : installedInWorker ? (
                        <span className="text-emerald-400">Installed</span>
                      ) : (
                        <span className="text-amber-400">Awaiting Worker</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
