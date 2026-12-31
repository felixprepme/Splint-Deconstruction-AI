import { ProcessingProfile, StudioSettings } from '../types/studio';
import { detectBrowserHardware } from '../engine/format';

interface SettingsViewProps {
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
}

export function SettingsView({ settings, onUpdateSettings }: SettingsViewProps) {
  const hw = detectBrowserHardware();

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 lg:p-8">
      <div className="border-b border-hairline pb-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
          Settings &amp; Desktop Architecture
        </h1>
        <p className="mt-1 text-[13px] text-ink-secondary">
          Audio engine preferences, privacy defaults, hardware summary, and Tauri 2 native architecture layout.
        </p>
      </div>

      <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-5 text-[13px]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-ink-primary">Interface Complexity</p>
            <p className="text-[12px] text-ink-muted">Default is Professional Mode for full console and DSP controls.</p>
          </div>
          <div className="flex rounded-md border border-hairline bg-obsidian p-0.5">
            {(['professional', 'beginner'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => onUpdateSettings({ experienceMode: mode })}
                className={`rounded px-3 py-1 text-[12px] font-medium capitalize transition-colors ${
                  settings.experienceMode === mode
                    ? 'bg-accent-blue text-[#081826]'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4">
          <div>
            <p className="font-semibold text-ink-primary">Preferred Export Sample Rate</p>
            <p className="text-[12px] text-ink-muted">Used as default in Export Centre WAV rendering.</p>
          </div>
          <select
            value={settings.preferredSampleRate}
            onChange={(e) =>
              onUpdateSettings({
                preferredSampleRate: Number(e.target.value) as 44100 | 48000 | 96000,
              })
            }
            className="rounded-md border border-hairline-strong bg-obsidian px-3 py-1.5 font-mono text-[12px] text-ink-primary"
          >
            <option value={44100}>44.1 kHz</option>
            <option value={48000}>48.0 kHz</option>
            <option value={96000}>96.0 kHz</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4">
          <div>
            <p className="font-semibold text-ink-primary">Default Separation Profile</p>
            <p className="text-[12px] text-ink-muted">Applied when opening the Stem Separation panel.</p>
          </div>
          <select
            value={settings.defaultProfile}
            onChange={(e) =>
              onUpdateSettings({ defaultProfile: e.target.value as ProcessingProfile })
            }
            className="rounded-md border border-hairline-strong bg-obsidian px-3 py-1.5 text-[12px] text-ink-primary"
          >
            <option value="fast_preview">Fast Preview</option>
            <option value="balanced">Balanced</option>
            <option value="high_quality">High Quality</option>
            <option value="maximum_detail">Maximum Detail</option>
          </select>
        </div>

        <label className="flex items-start justify-between gap-4 border-t border-hairline pt-4 cursor-pointer">
          <div>
            <p className="font-semibold text-ink-primary">Auto-analyze Audio on Import</p>
            <p className="text-[12px] text-ink-muted">
              Runs local DSP BPM, key, loudness, chord, vocal contour, and transient analysis immediately after decoding.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.autoAnalyzeOnImport}
            onChange={(e) => onUpdateSettings({ autoAnalyzeOnImport: e.target.checked })}
            className="mt-1 accent-accent-blue"
          />
        </label>
      </section>

      <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-3 text-[13px]">
        <h2 className="font-semibold text-ink-primary">Privacy &amp; Local-First Data Handling</h2>
        <p className="leading-relaxed text-ink-secondary">
          Audio recordings are decoded inside the browser and saved exclusively in your local IndexedDB database. Recordings are never transmitted to Gemini or external APIs. The server-side SPLINT AI assistant receives only text instructions, track names, BPM/key metadata, and optional spectrogram frequency coordinates.
        </p>
      </section>

      <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-3 text-[13px]">
        <h2 className="font-semibold text-ink-primary">Detected Browser Hardware</h2>
        <dl className="grid gap-3 sm:grid-cols-2 text-[12px]">
          <div>
            <dt className="text-ink-muted">Operating System</dt>
            <dd className="font-mono text-ink-primary">{hw.os}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">CPU Threads</dt>
            <dd className="font-mono text-ink-primary tabular-nums">{hw.cpuThreads}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Reported Device Memory</dt>
            <dd className="font-mono text-ink-primary tabular-nums">
              {hw.memoryGb ? `${hw.memoryGb} GB (browser-capped)` : 'Unavailable in browser'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">WebGL GPU Renderer</dt>
            <dd className="truncate font-mono text-ink-primary">{hw.gpuRenderer || 'Unavailable'}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-hairline bg-charcoal p-5 space-y-2 text-[12px] text-ink-secondary">
        <h2 className="text-[14px] font-semibold text-ink-primary">Tauri 2 Native Packaging Layout</h2>
        <p>Included configuration blueprints prepare this React + TypeScript codebase for desktop packaging:</p>
        <ul className="list-disc pl-5 space-y-1 font-mono text-[11px] text-ink-muted pt-1">
          <li>native/tauri/tauri.conf.json — macOS (dmg) &amp; Windows (nsis/msi) shell config</li>
          <li>native/python_worker/worker.py — FastAPI CUDA / Apple MPS Demucs &amp; Open-Unmix sidecar</li>
          <li>src/engine/multitrackEngine.ts — Audio engine contract swappable to C++/JUCE IPC</li>
          <li>src/engine/storage.ts — Persistence contract swappable to native SQLite + asset directory</li>
        </ul>
      </section>
    </div>
  );
}
