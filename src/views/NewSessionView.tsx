import { useRef, useState } from 'react';
import { FileAudio, Upload, X } from 'lucide-react';
import { formatBytes } from '../engine/format';

interface NewSessionViewProps {
  onCreateSession: (name: string, description: string, files: File[]) => Promise<void>;
  isImporting: boolean;
  importError: string | null;
}

export function NewSessionView({ onCreateSession, isImporting, importError }: NewSessionViewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    if (arr.length === 0) return;
    setFiles((prev) => [...prev, ...arr]);
    if (!name.trim() && arr[0]) {
      setName(arr[0].name.replace(/\.[^.]+$/, ''));
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0 || isImporting) return;
    await onCreateSession(name.trim() || 'Untitled Session', description.trim(), files);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 lg:p-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-primary">
          New Audio Session
        </h1>
        <p className="mt-1 text-[14px] text-ink-secondary">
          Import one stereo mix or multiple synchronized stems. Original binary files are preserved non-destructively in local browser storage.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6 rounded-xl border border-hairline bg-charcoal p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="session-name" className="block text-[12px] font-medium text-ink-secondary">
              Session Name
            </label>
            <input
              id="session-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Midnight Tape Master"
              className="mt-1.5 w-full rounded-md border border-hairline-strong bg-obsidian px-3 py-2 text-[14px] text-ink-primary placeholder:text-ink-muted focus:border-accent-blue focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="session-desc" className="block text-[12px] font-medium text-ink-secondary">
              Notes (Optional)
            </label>
            <input
              id="session-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Recording source, client, or deconstruction goal"
              className="mt-1.5 w-full rounded-md border border-hairline-strong bg-obsidian px-3 py-2 text-[14px] text-ink-primary placeholder:text-ink-muted focus:border-accent-blue focus:outline-none"
            />
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-10 text-center transition-colors ${
            dragging
              ? 'border-accent-cyan bg-accent-cyan/5'
              : 'border-hairline-strong bg-obsidian hover:border-accent-blue'
          }`}
        >
          <Upload size={22} className="text-ink-muted" />
          <p className="mt-2.5 text-[14px] font-medium text-ink-primary">
            Select or drag audio recordings here
          </p>
          <p className="mt-1 text-[12px] text-ink-muted">
            Supports WAV, AIFF, FLAC, MP3, M4A, AAC, and OGG. Multi-file selection supported.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.wav,.aiff,.aif,.flac,.mp3,.m4a,.aac,.ogg"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {files.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] text-ink-secondary">
              <span>Queued Files ({files.length})</span>
              <span>First file sets the Original Reference track</span>
            </div>
            <div className="divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-obsidian">
              {files.map((f, idx) => (
                <div key={`${f.name}-${idx}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileAudio size={15} className="shrink-0 text-accent-cyan" />
                    <span className="truncate font-medium text-ink-primary">{f.name}</span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
                      {formatBytes(f.size)} · {idx === 0 ? 'Reference Mix' : 'Synchronized Stem'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    className="rounded p-1 text-ink-muted hover:bg-slate-panel hover:text-ink-primary"
                    aria-label={`Remove ${f.name}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {importError && (
          <p className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-[13px] text-red-300">
            {importError}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-hairline pt-4">
          <button
            type="submit"
            disabled={files.length === 0 || isImporting}
            className="glass-btn rounded-md px-5 py-2 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-45 transition-colors"
          >
            {isImporting ? 'Decoding & Analyzing…' : 'Create Session & Analyze'}
          </button>
        </div>
      </form>
    </div>
  );
}
