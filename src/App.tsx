import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AssistantMessage,
  AssistantPipelineStep,
  AudioTrackRecord,
  ExtractionNode,
  NavSection,
  ProcessingProfile,
  SeparationJobRecord,
  SpectralSelection,
  SplintProject,
  StudioSettings,
  TRACK_COLORS,
  TrackCategory,
  WorkerStatus,
} from './types/studio';
import {
  analyzeAudioBuffer,
  buildAudioMetadata,
  computePeaks,
} from './engine/dsp';
import { BrowserSplitMode, separateStemsInBrowserDsp } from './engine/stemSeparator';
import { encodeAudioBufferToWav } from './engine/audioExport';
import { AuditionMode, audioEngine } from './engine/multitrackEngine';
import {
  deleteAudioBlob,
  loadActiveProjectId,
  loadAudioBlob,
  loadProjects,
  loadSettings,
  saveActiveProjectId,
  saveAudioBlob,
  saveProjects,
  saveSettings,
} from './engine/storage';
import { MODEL_REGISTRY } from './engine/modelRegistry';
import { formatHz, formatTimecode, makeId } from './engine/format';
import { TopRibbon } from './components/TopRibbon';
import { HomeView } from './views/HomeView';
import { NewSessionView } from './views/NewSessionView';
import { AnalysisView } from './views/AnalysisView';
import { SeparationView } from './views/SeparationView';
import { RecursiveTreeView } from './views/RecursiveTreeView';
import { MultitrackView } from './views/MultitrackView';
import { SpectralEditorView } from './views/SpectralEditorView';
import { VocalStudioView } from './views/VocalStudioView';
import { DrumStudioView } from './views/DrumStudioView';
import { AssistantView } from './views/AssistantView';
import { MixerView } from './views/MixerView';
import { ExportCentreView } from './views/ExportCentreView';
import { ModelManagerView } from './views/ModelManagerView';
import { SettingsView } from './views/SettingsView';

const JOB_ID_SAFE = /^[a-zA-Z0-9_-]{1,64}$/;

function guessCategoryFromName(name: string): TrackCategory {
  const n = name.toLowerCase();
  if (n.includes('vocal') || n.includes('vox')) return n.includes('back') || n.includes('harm') ? 'backing_vocals' : 'vocals';
  if (n.includes('kick')) return 'kick';
  if (n.includes('snare')) return 'snare';
  if (n.includes('hat') || n.includes('hh')) return 'hihat';
  if (n.includes('drum')) return 'drums';
  if (n.includes('bass')) return 'bass';
  if (n.includes('guitar') || n.includes('gtr')) return 'guitar';
  if (n.includes('piano') || n.includes('key')) return 'piano';
  if (n.includes('synth')) return 'synth';
  if (n.includes('string')) return 'strings';
  if (n.includes('mid')) return 'mid';
  if (n.includes('side')) return 'side';
  return 'other';
}

function makeDefaultTrackMix() {
  return {
    mute: false,
    solo: false,
    locked: false,
    phaseInvert: false,
    volumeDb: 0,
    clipGainDb: 0,
    pan: 0,
    eq: { lowGainDb: 0, midGainDb: 0, midFreqHz: 1000, highGainDb: 0, enabled: false },
    compressor: { thresholdDb: -18, ratio: 3, attackMs: 10, releaseMs: 120, enabled: false },
    reverbSend: 0,
    delaySend: 0,
    groupName: null,
  };
}

export default function App() {
  const [projects, setProjects] = useState<SplintProject[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => loadActiveProjectId());
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [settings, setSettings] = useState<StudioSettings>(() => loadSettings());

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [masterVolumeDb, setMasterVolumeDb] = useState(0);
  const [auditionMode, setAuditionMode] = useState<AuditionMode>('mix');

  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<SpectralSelection | null>(null);
  const [pendingAssistantPrompt, setPendingAssistantPrompt] = useState<string | null>(null);
  const [generalAssistantMessages, setGeneralAssistantMessages] = useState<AssistantMessage[]>([]);
  const [separationBusy, setSeparationBusy] = useState(false);
  const [separationProgress, setSeparationProgress] = useState<{ pct: number; stage: string } | null>(null);

  const [workerStatus, setWorkerStatus] = useState<WorkerStatus>({
    connected: false,
    mode: 'browser_preview',
    reason: 'Checking local worker endpoint…',
    endpointLabel: null,
    hardware: null,
    availableModels: [],
  });
  const [refreshingWorker, setRefreshingWorker] = useState(false);

  const globalImportRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3600);
  }, []);

  // Persist projects and settings locally
  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveActiveProjectId(activeProjectId);
  }, [activeProjectId]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Check local Python/PyTorch worker status
  const refreshWorkerStatus = useCallback(async () => {
    setRefreshingWorker(true);
    try {
      const res = await fetch('/api/worker/status');
      const data = await res.json();
      setWorkerStatus(data);
    } catch {
      setWorkerStatus({
        connected: false,
        mode: 'worker_unreachable',
        reason: 'Could not query worker status API.',
        endpointLabel: null,
        hardware: null,
        availableModels: [],
      });
    } finally {
      setRefreshingWorker(false);
    }
  }, []);

  useEffect(() => {
    void refreshWorkerStatus();
  }, [refreshWorkerStatus]);

  // Load audio blobs from IndexedDB whenever active project changes
  useEffect(() => {
    let cancelled = false;
    async function hydrateBuffers() {
      audioEngine.clearProjectBuffers();
      setIsPlaying(false);
      setCurrentTimeSec(0);
      if (!activeProject) {
        setDurationSec(0);
        return;
      }
      for (const track of activeProject.tracks) {
        const blob = await loadAudioBlob(track.audioBlobKey);
        if (cancelled || !blob) continue;
        try {
          const ctx = audioEngine.ensureContext();
          const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
          if (!cancelled) {
            audioEngine.setTrackBuffer(track.id, decoded);
          }
        } catch {
          // ignore unreadable blob
        }
      }
      if (!cancelled) {
        setDurationSec(audioEngine.getDuration());
        audioEngine.setLoop(
          activeProject.loopEnabled,
          activeProject.loopStartSec,
          activeProject.loopEndSec || audioEngine.getDuration()
        );
      }
    }
    void hydrateBuffers();
    return () => {
      cancelled = true;
    };
    // Hydrate only when project ID switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  // Keep engine synced with live track edits (mute/solo/volume/EQ/compressor/pan/phase)
  useEffect(() => {
    if (activeProject) {
      audioEngine.syncTracks(activeProject.tracks);
      audioEngine.setLoop(
        activeProject.loopEnabled,
        activeProject.loopStartSec,
        activeProject.loopEndSec || durationSec
      );
    }
  }, [activeProject, durationSec]);

  // Smooth playhead animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    const tick = () => {
      setCurrentTimeSec(audioEngine.getCurrentTime());
      setIsPlaying(audioEngine.getIsPlaying());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  // Spacebar play/pause shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (!activeProject || durationSec <= 0) return;
      e.preventDefault();
      if (audioEngine.getIsPlaying()) {
        audioEngine.pause();
        setIsPlaying(false);
      } else {
        void audioEngine.play(activeProject.tracks);
        setIsPlaying(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProject, durationSec]);

  const updateProject = useCallback(
    (projectId: string, updater: (p: SplintProject) => SplintProject) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId ? { ...updater(p), updatedAt: new Date().toISOString() } : p
        )
      );
    },
    []
  );

  // Decode + store audio files into a new or existing session
  const buildTrackFromFile = async (
    projectId: string,
    file: File,
    isOriginal: boolean,
    parentTrackId: string | null
  ): Promise<{ track: AudioTrackRecord; buffer: AudioBuffer; node: ExtractionNode }> => {
    const buffer = await audioEngine.decodeFile(file);
    const metadata = await buildAudioMetadata(file, buffer);
    const peaks = computePeaks(buffer, 1200);
    const trackId = makeId('trk');
    const blobKey = `blob_${trackId}`;

    // Preserve exact original binary file non-destructively
    await saveAudioBlob(blobKey, file);

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const category: TrackCategory = isOriginal ? 'original' : guessCategoryFromName(baseName);

    const track: AudioTrackRecord = {
      id: trackId,
      projectId,
      name: baseName,
      category,
      color: TRACK_COLORS[category],
      origin: isOriginal ? 'original_import' : 'imported_stem',
      parentTrackId,
      extractionMethod: isOriginal ? 'Original Source Import' : 'Imported External Stem',
      modelId: null,
      profile: null,
      confidenceNote: isOriginal ? 'Lossless source reference.' : 'User-supplied stem file.',
      createdAt: new Date().toISOString(),
      audioBlobKey: blobKey,
      metadata,
      peaks,
      ...makeDefaultTrackMix(),
    };

    const node: ExtractionNode = {
      id: makeId('node'),
      trackId,
      parentNodeId: null,
      label: baseName,
      category,
      origin: track.origin,
      modelName: isOriginal ? 'Source Import' : 'External Stem',
      method: track.extractionMethod,
      profile: null,
      createdAt: track.createdAt,
      confidenceNote: track.confidenceNote || '',
    };

    return { track, buffer, node };
  };

  const handleCreateSession = async (name: string, description: string, files: File[]) => {
    setIsImporting(true);
    setImportError(null);
    try {
      const projectId = makeId('proj');
      const tracks: AudioTrackRecord[] = [];
      const nodes: ExtractionNode[] = [];
      let primaryBuffer: AudioBuffer | null = null;
      let primaryNodeId: string | null = null;

      audioEngine.clearProjectBuffers();

      for (let i = 0; i < files.length; i++) {
        const isOrig = i === 0;
        const { track, buffer, node } = await buildTrackFromFile(
          projectId,
          files[i],
          isOrig,
          isOrig ? null : tracks[0]?.id ?? null
        );
        if (isOrig) {
          primaryBuffer = buffer;
          primaryNodeId = node.id;
        } else {
          node.parentNodeId = primaryNodeId;
        }
        audioEngine.setTrackBuffer(track.id, buffer);
        tracks.push(track);
        nodes.push(node);
      }

      const analysis =
        primaryBuffer && settings.autoAnalyzeOnImport ? analyzeAudioBuffer(primaryBuffer) : null;

      const markers = analysis
        ? analysis.sections.map((s, idx) => ({
            id: makeId('mrk'),
            label: s.label,
            timeSec: s.startSec,
            endSec: s.endSec,
            kind: 'section' as const,
            color: idx === 0 ? '#64748b' : idx % 2 === 1 ? '#3b82f6' : '#06b6d4',
          }))
        : [];

      const now = new Date().toISOString();
      const newProject: SplintProject = {
        id: projectId,
        name,
        description,
        createdAt: now,
        updatedAt: now,
        tracks,
        extractionTree: nodes,
        markers,
        jobs: [],
        analysis,
        assistantHistory: [],
        loopEnabled: false,
        loopStartSec: 0,
        loopEndSec: primaryBuffer?.duration ?? 0,
        snapToGrid: true,
      };

      setProjects((prev) => [newProject, ...prev]);
      setActiveProjectId(projectId);
      setDurationSec(audioEngine.getDuration());
      setCurrentTimeSec(0);
      setActiveSection('multitrack');
      showToast(`Imported ${files.length} audio ${files.length === 1 ? 'file' : 'files'} into "${name}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to decode selected audio file.';
      setImportError(msg);
      showToast(msg);
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportAdditionalStems = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    if (!activeProject) {
      const defaultName = fileArr[0].name.replace(/\.[^.]+$/, '');
      await handleCreateSession(defaultName, '', fileArr);
      return;
    }

    setIsImporting(true);
    try {
      const parentTrack = activeProject.tracks[0];
      const parentNode = activeProject.extractionTree.find((n) => n.trackId === parentTrack?.id);
      const newTracks: AudioTrackRecord[] = [];
      const newNodes: ExtractionNode[] = [];

      for (const file of fileArr) {
        const { track, buffer, node } = await buildTrackFromFile(
          activeProject.id,
          file,
          false,
          parentTrack?.id ?? null
        );
        node.parentNodeId = parentNode?.id ?? null;
        audioEngine.setTrackBuffer(track.id, buffer);
        newTracks.push(track);
        newNodes.push(node);
      }

      updateProject(activeProject.id, (p) => ({
        ...p,
        tracks: [...p.tracks, ...newTracks],
        extractionTree: [...p.extractionTree, ...newNodes],
      }));
      setDurationSec(audioEngine.getDuration());
      showToast(`Added ${newTracks.length} synchronized ${newTracks.length === 1 ? 'stem' : 'stems'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to decode imported audio.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleDeleteProject = async (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (target) {
      for (const t of target.tracks) {
        await deleteAudioBlob(t.audioBlobKey).catch(() => {});
      }
    }
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProjectId === id) {
      setActiveProjectId(null);
      audioEngine.clearProjectBuffers();
      setIsPlaying(false);
      setDurationSec(0);
      setCurrentTimeSec(0);
      setActiveSection('home');
    }
  };

  const handleRunBrowserSplit = async (parentTrackId: string, mode: BrowserSplitMode) => {
    if (!activeProject || separationBusy) return;
    const parentTrack = activeProject.tracks.find((t) => t.id === parentTrackId);
    const parentBuf = audioEngine.getTrackBuffer(parentTrackId);
    if (!parentTrack || !parentBuf) {
      showToast('Source track buffer not available.');
      return;
    }
    if (mode === 'mid_side' && parentBuf.numberOfChannels < 2) {
      showToast('Mid/Side matrix requires a stereo (2-channel) track.');
      return;
    }

    setSeparationBusy(true);
    setSeparationProgress({ pct: 2, stage: 'Preparing zero-phase LR4 crossovers & 4096-pt Wiener STFT…' });

    try {
      const ctx = audioEngine.ensureContext();
      const results = await separateStemsInBrowserDsp(ctx, parentBuf, mode, (pct, stage) => {
        setSeparationProgress({ pct, stage });
      });
      const parentNode = activeProject.extractionTree.find((n) => n.trackId === parentTrack.id);

      const newTracks: AudioTrackRecord[] = [];
      const newNodes: ExtractionNode[] = [];

      for (const stem of results) {
        const id = makeId('trk');
        const key = `blob_${id}`;
        const wavBlob = encodeAudioBufferToWav(stem.buffer, 24);
        await saveAudioBlob(key, wavBlob);
        audioEngine.setTrackBuffer(id, stem.buffer);

        const isMidSide = mode === 'mid_side';
        const origin = isMidSide ? 'dsp_mid_side' : 'dsp_stft_split';
        const method = isMidSide
          ? 'DSP Mid/Side Matrix (Exact, Non-AI)'
          : mode === 'core_4'
            ? 'LR4 + 4096-pt Wiener 4-Stem (DSP Preview)'
            : 'LR4 + 4096-pt Wiener 6-Stem (DSP Preview)';

        const track: AudioTrackRecord = {
          id,
          projectId: activeProject.id,
          name: stem.label,
          category: stem.category,
          color: TRACK_COLORS[stem.category],
          origin,
          parentTrackId: parentTrack.id,
          extractionMethod: method,
          modelId: isMidSide ? 'dsp-mid-side' : `dsp-stft-${mode}`,
          profile: null,
          confidenceNote: stem.note,
          createdAt: new Date().toISOString(),
          audioBlobKey: key,
          metadata: {
            ...parentTrack.metadata,
            fileName: `${parentTrack.name}_${stem.key}.wav`,
            fileSizeBytes: wavBlob.size,
            formatLabel: 'WAV (24-bit DSP)',
            bitDepth: 24,
            channels: stem.buffer.numberOfChannels,
            importedAt: new Date().toISOString(),
          },
          peaks: computePeaks(stem.buffer, 1200),
          ...makeDefaultTrackMix(),
        };

        const node: ExtractionNode = {
          id: makeId('node'),
          trackId: id,
          parentNodeId: parentNode?.id ?? null,
          label: track.name,
          category: stem.category,
          origin,
          modelName: isMidSide ? 'Mid / Side Stereo Matrix' : 'LR4 + 4096-pt Wiener Separator (Non-AI)',
          method,
          profile: null,
          createdAt: track.createdAt,
          confidenceNote: stem.note,
        };

        newTracks.push(track);
        newNodes.push(node);
      }

      updateProject(activeProject.id, (p) => ({
        ...p,
        tracks: [
          ...p.tracks.map((t) => (t.id === parentTrack.id ? { ...t, mute: true } : t)),
          ...newTracks,
        ],
        extractionTree: [...p.extractionTree, ...newNodes],
      }));

      setDurationSec(audioEngine.getDuration());
      showToast(
        `Separated "${parentTrack.name}" into ${newTracks.length} real stems (parent muted for clean audition).`
      );
      setActiveSection('multitrack');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stem separation failed.');
    } finally {
      setSeparationBusy(false);
      setTimeout(() => setSeparationProgress(null), 900);
    }
  };

  const handleRunNeuralJob = async (params: {
    parentTrackId: string;
    modelId: string;
    profile: ProcessingProfile;
    targetStems: string[];
  }) => {
    if (!activeProject || separationBusy) return;
    const projectId = activeProject.id;
    const parent = activeProject.tracks.find((t) => t.id === params.parentTrackId);
    const model = MODEL_REGISTRY.find((m) => m.id === params.modelId);
    if (!parent || !model) return;

    if (params.modelId === 'dsp-mid-side') {
      await handleRunBrowserSplit(params.parentTrackId, 'mid_side');
      return;
    }

    const patchJob = (jobId: string, patch: Partial<SeparationJobRecord>) => {
      updateProject(projectId, (p) => ({
        ...p,
        jobs: p.jobs.map((j) => (j.id === jobId ? { ...j, ...patch } : j)),
      }));
    };

    const jobRecord: SeparationJobRecord = {
      id: makeId('job'),
      projectId,
      parentTrackId: parent.id,
      modelId: model.id,
      modelName: model.name,
      profile: params.profile,
      targetStems: params.targetStems,
      status: 'queued',
      progress: 0,
      message: 'Checking local Python/PyTorch worker…',
      createdAt: new Date().toISOString(),
      completedAt: null,
    };

    if (!workerStatus.connected) {
      jobRecord.status = 'blocked_no_worker';
      jobRecord.message =
        'Local Python/PyTorch Demucs worker is not connected. Launch native/python_worker/worker.py and set SPLINT_WORKER_URL for studio-clean isolated neural stems.';
      updateProject(projectId, (p) => ({
        ...p,
        jobs: [jobRecord, ...p.jobs],
      }));
      showToast('Worker not connected — launch python/worker.py to run genuine Demucs separation.');
      return;
    }

    setSeparationBusy(true);
    setSeparationProgress({ pct: 4, stage: `Preparing "${parent.name}" for ${model.name}…` });

    try {
      let uploadBlob = await loadAudioBlob(parent.audioBlobKey);
      let uploadName = parent.metadata.fileName || `${parent.name}.wav`;
      if (!uploadBlob) {
        const buf = audioEngine.getTrackBuffer(parent.id);
        if (!buf) {
          throw new Error('Source audio buffer is not available for upload.');
        }
        uploadBlob = encodeAudioBufferToWav(buf, 24);
        uploadName = `${parent.name}.wav`;
      }

      const formData = new FormData();
      formData.append('file', uploadBlob, uploadName);
      formData.append('model_id', params.modelId);
      formData.append('profile', params.profile);

      setSeparationProgress({ pct: 8, stage: `Uploading audio to local ${model.name} worker…` });
      const res = await fetch('/api/worker/separate', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        jobRecord.status = res.status === 503 ? 'blocked_no_worker' : 'failed';
        jobRecord.message = data.error || 'Worker rejected the separation request.';
        updateProject(projectId, (p) => ({ ...p, jobs: [jobRecord, ...p.jobs] }));
        showToast(jobRecord.message);
        return;
      }

      const activeJobId = typeof data.id === 'string' && JOB_ID_SAFE.test(data.id) ? data.id : jobRecord.id;
      jobRecord.id = activeJobId;
      jobRecord.status = 'running';
      jobRecord.progress = typeof data.progress === 'number' ? data.progress : 10;
      jobRecord.message = data.message || `Running ${model.name} on local PyTorch worker…`;

      updateProject(projectId, (p) => ({ ...p, jobs: [jobRecord, ...p.jobs] }));
      showToast(`Uploaded to local worker — running ${model.name}.`);

      // Poll worker job until completed, failed, or timed out (max ~10 minutes)
      let finishedJob: {
        status?: string;
        progress?: number;
        message?: string;
        stems?: { name?: string; url?: string }[];
      } | null = null;

      for (let attempt = 0; attempt < 300; attempt++) {
        await new Promise((r) => setTimeout(r, 2000));
        if (!mountedRef.current) return;

        const pollRes = await fetch(`/api/worker/jobs/${encodeURIComponent(activeJobId)}`);
        const pollData = await pollRes.json().catch(() => ({}));
        if (!pollRes.ok) {
          throw new Error(pollData.error || 'Lost connection to worker job status.');
        }

        const pct = typeof pollData.progress === 'number' ? pollData.progress : 15;
        const msg = typeof pollData.message === 'string' ? pollData.message : 'Separating stems…';
        setSeparationProgress({ pct, stage: msg });
        patchJob(activeJobId, {
          status: pollData.status === 'completed' ? 'completed' : pollData.status === 'failed' ? 'failed' : 'running',
          progress: pct,
          message: msg,
        });

        if (pollData.status === 'completed' || pollData.status === 'failed') {
          finishedJob = pollData;
          break;
        }
      }

      if (!finishedJob) {
        patchJob(activeJobId, { status: 'failed', message: 'Timed out waiting for local worker job.' });
        showToast('Timed out waiting for Demucs worker job.');
        return;
      }

      if (finishedJob.status === 'failed') {
        showToast(finishedJob.message || 'Neural separation worker reported a failure.');
        return;
      }

      const stemItems = Array.isArray(finishedJob.stems)
        ? finishedJob.stems.filter(
            (s): s is { name: string; url?: string } =>
              typeof s?.name === 'string' && JOB_ID_SAFE.test(s.name)
          )
        : [];

      if (stemItems.length === 0) {
        patchJob(activeJobId, { status: 'failed', message: 'Worker completed without returning WAV stems.' });
        showToast('Worker returned no stem files.');
        return;
      }

      setSeparationProgress({ pct: 92, stage: `Importing ${stemItems.length} neural WAV stems…` });
      const ctx = audioEngine.ensureContext();
      const parentNode = activeProject.extractionTree.find((n) => n.trackId === parent.id);
      const newTracks: AudioTrackRecord[] = [];
      const newNodes: ExtractionNode[] = [];

      for (const stemItem of stemItems) {
        const stemRes = await fetch(
          `/api/worker/jobs/${encodeURIComponent(activeJobId)}/stems/${encodeURIComponent(stemItem.name)}`
        );
        if (!stemRes.ok) continue;
        const wavBlob = await stemRes.blob();
        const decoded = await ctx.decodeAudioData(await wavBlob.arrayBuffer());
        const id = makeId('trk');
        const blobKey = `blob_${id}`;
        await saveAudioBlob(blobKey, wavBlob);
        audioEngine.setTrackBuffer(id, decoded);

        const category = guessCategoryFromName(stemItem.name);
        const label = stemItem.name
          .replace(/[_-]+/g, ' ')
          .replace(/\b\w/g, (ch) => ch.toUpperCase());

        const track: AudioTrackRecord = {
          id,
          projectId,
          name: label,
          category,
          color: TRACK_COLORS[category],
          origin: 'neural_separation',
          parentTrackId: parent.id,
          extractionMethod: `${model.name} (Neural GPU/CPU)`,
          modelId: model.id,
          profile: params.profile,
          confidenceNote: 'Genuine neural stem extracted by local Python/PyTorch Demucs worker.',
          createdAt: new Date().toISOString(),
          audioBlobKey: blobKey,
          metadata: {
            ...parent.metadata,
            fileName: `${parent.name}_${stemItem.name}.wav`,
            fileSizeBytes: wavBlob.size,
            formatLabel: 'WAV (Neural Stem)',
            sampleRate: decoded.sampleRate,
            channels: decoded.numberOfChannels,
            durationSec: decoded.duration,
            importedAt: new Date().toISOString(),
          },
          peaks: computePeaks(decoded, 1200),
          ...makeDefaultTrackMix(),
        };

        const node: ExtractionNode = {
          id: makeId('node'),
          trackId: id,
          parentNodeId: parentNode?.id ?? null,
          label,
          category,
          origin: 'neural_separation',
          modelName: model.name,
          method: `${model.name} (${params.profile.replace(/_/g, ' ')})`,
          profile: params.profile,
          createdAt: track.createdAt,
          confidenceNote: track.confidenceNote || '',
        };

        newTracks.push(track);
        newNodes.push(node);
      }

      if (newTracks.length === 0) {
        patchJob(activeJobId, { status: 'failed', message: 'Failed to download/decode WAV stems from worker.' });
        showToast('Could not decode neural stems returned by worker.');
        return;
      }

      updateProject(projectId, (p) => ({
        ...p,
        tracks: [
          ...p.tracks.map((t) => (t.id === parent.id ? { ...t, mute: true } : t)),
          ...newTracks,
        ],
        extractionTree: [...p.extractionTree, ...newNodes],
        jobs: p.jobs.map((j) =>
          j.id === activeJobId
            ? {
                ...j,
                status: 'completed',
                progress: 100,
                completedAt: new Date().toISOString(),
                message: `Imported ${newTracks.length} neural stems via ${model.name}.`,
              }
            : j
        ),
      }));
      setDurationSec(audioEngine.getDuration());
      showToast(`Imported ${newTracks.length} studio-clean ${model.name} stems (parent muted).`);
      setActiveSection('multitrack');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reach server worker bridge.';
      jobRecord.status = 'failed';
      jobRecord.message = msg;
      updateProject(projectId, (p) => {
        const exists = p.jobs.some((j) => j.id === jobRecord.id);
        return {
          ...p,
          jobs: exists
            ? p.jobs.map((j) => (j.id === jobRecord.id ? { ...j, status: 'failed', message: msg } : j))
            : [jobRecord, ...p.jobs],
        };
      });
      showToast(msg);
    } finally {
      if (mountedRef.current) {
        setSeparationBusy(false);
        setTimeout(() => setSeparationProgress(null), 900);
      }
    }
  };

  const handleQueuePlannedStep = async (step: AssistantPipelineStep) => {
    if (!activeProject || activeProject.tracks.length === 0) return;
    if (step.modelId === 'dsp-mid-side') {
      await handleRunBrowserSplit(activeProject.tracks[0].id, 'mid_side');
      return;
    }
    await handleRunNeuralJob({
      parentTrackId: activeProject.tracks[0].id,
      modelId: step.modelId,
      profile: 'high_quality',
      targetStems: [step.targetElement],
    });
  };

  const handleUpdateTrack = (trackId: string, patch: Partial<AudioTrackRecord>) => {
    if (!activeProject) return;
    updateProject(activeProject.id, (p) => ({
      ...p,
      tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
    }));
  };

  const handleDuplicateTrack = async (trackId: string) => {
    if (!activeProject) return;
    const orig = activeProject.tracks.find((t) => t.id === trackId);
    const buf = audioEngine.getTrackBuffer(trackId);
    if (!orig || !buf) return;
    const blob = await loadAudioBlob(orig.audioBlobKey);
    const newId = makeId('trk');
    const newKey = `blob_${newId}`;
    if (blob) await saveAudioBlob(newKey, blob);
    audioEngine.setTrackBuffer(newId, buf);
    const dup: AudioTrackRecord = {
      ...orig,
      id: newId,
      name: `${orig.name} Copy`,
      audioBlobKey: newKey,
      createdAt: new Date().toISOString(),
    };
    updateProject(activeProject.id, (p) => ({
      ...p,
      tracks: [...p.tracks, dup],
    }));
    showToast(`Duplicated "${orig.name}".`);
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!activeProject || activeProject.tracks.length <= 1) return;
    const target = activeProject.tracks.find((t) => t.id === trackId);
    if (target) {
      await deleteAudioBlob(target.audioBlobKey).catch(() => {});
    }
    audioEngine.removeTrackBuffer(trackId);
    updateProject(activeProject.id, (p) => ({
      ...p,
      tracks: p.tracks.filter((t) => t.id !== trackId),
      extractionTree: p.extractionTree.filter((n) => n.trackId !== trackId),
    }));
  };

  const handlePlayPause = () => {
    if (!activeProject || durationSec <= 0) return;
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      void audioEngine.play(activeProject.tracks);
      setIsPlaying(true);
    }
  };

  const handleStop = () => {
    audioEngine.stop();
    setIsPlaying(false);
    setCurrentTimeSec(0);
  };

  const handleSeek = (t: number) => {
    audioEngine.seek(t);
    setCurrentTimeSec(t);
  };

  const handleReanalyze = () => {
    if (!activeProject) return;
    const primary = activeProject.tracks.find((t) => t.origin === 'original_import') || activeProject.tracks[0];
    const buf = primary ? audioEngine.getTrackBuffer(primary.id) : undefined;
    if (!buf) {
      showToast('No decoded audio buffer loaded.');
      return;
    }
    const analysis = analyzeAudioBuffer(buf);
    updateProject(activeProject.id, (p) => ({ ...p, analysis }));
    showToast(`Re-analyzed: ${analysis.bpm} BPM · ${analysis.key} ${analysis.scale}.`);
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-obsidian text-ink-primary">
      <TopRibbon
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        project={activeProject}
        isPlaying={isPlaying}
        currentTimeSec={currentTimeSec}
        durationSec={durationSec}
        auditionMode={auditionMode}
        workerConnected={workerStatus.connected}
        onAuditionModeChange={(mode) => {
          setAuditionMode(mode);
          audioEngine.setAuditionMode(mode);
        }}
        onPlayPause={handlePlayPause}
        onStop={handleStop}
        onToggleLoop={() => {
          if (!activeProject) return;
          updateProject(activeProject.id, (p) => ({
            ...p,
            loopEnabled: !p.loopEnabled,
            loopEndSec: p.loopEndSec > p.loopStartSec ? p.loopEndSec : durationSec,
          }));
        }}
        onImportClick={() => globalImportRef.current?.click()}
        onExportClick={() => setActiveSection('export')}
      />

      <main className="flex-1 min-h-0 overflow-y-auto bg-obsidian">
          {activeSection === 'home' && (
            <HomeView
              projects={projects}
              activeProjectId={activeProjectId}
              workerStatus={workerStatus}
              onOpenProject={(id, target = 'multitrack') => {
                setActiveProjectId(id);
                setActiveSection(target);
              }}
              onDeleteProject={(id) => void handleDeleteProject(id)}
              onCreateNew={() => setActiveSection('new-session')}
              onQuickImport={(files) => void handleImportAdditionalStems(files)}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'new-session' && (
            <NewSessionView
              onCreateSession={handleCreateSession}
              isImporting={isImporting}
              importError={importError}
            />
          )}

          {activeSection === 'analysis' && (
            <AnalysisView
              project={activeProject}
              onReanalyze={handleReanalyze}
              onUpdateOverrides={(overrides) => {
                if (!activeProject || !activeProject.analysis) return;
                updateProject(activeProject.id, (p) =>
                  p.analysis
                    ? { ...p, analysis: { ...p.analysis, userOverrides: overrides } }
                    : p
                );
              }}
              onSeek={handleSeek}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'separation' && (
            <SeparationView
              project={activeProject}
              workerStatus={workerStatus}
              defaultProfile={settings.defaultProfile}
              separationBusy={separationBusy}
              separationProgress={separationProgress}
              onRunNeuralJob={handleRunNeuralJob}
              onRunBrowserSplit={handleRunBrowserSplit}
              onImportStems={handleImportAdditionalStems}
              onNavigate={setActiveSection}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'recursive' && (
            <RecursiveTreeView
              project={activeProject}
              onToggleMute={(id) => {
                const t = activeProject?.tracks.find((x) => x.id === id);
                if (t) handleUpdateTrack(id, { mute: !t.mute });
              }}
              onToggleSolo={(id) => {
                const t = activeProject?.tracks.find((x) => x.id === id);
                if (t) handleUpdateTrack(id, { solo: !t.solo });
              }}
              onOpenInStudio={setActiveSection}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'multitrack' && (
            <MultitrackView
              project={activeProject}
              currentTimeSec={currentTimeSec}
              durationSec={durationSec}
              separationBusy={separationBusy}
              separationProgress={separationProgress}
              onQuickSeparate={handleRunBrowserSplit}
              onSeek={handleSeek}
              onUpdateTrack={handleUpdateTrack}
              onDuplicateTrack={(id) => void handleDuplicateTrack(id)}
              onDeleteTrack={(id) => void handleDeleteTrack(id)}
              onAddMarker={(label, timeSec) => {
                if (!activeProject) return;
                updateProject(activeProject.id, (p) => ({
                  ...p,
                  markers: [
                    ...p.markers,
                    { id: makeId('mrk'), label, timeSec, kind: 'user' as const, color: '#7dd3fc' },
                  ].sort((a, b) => a.timeSec - b.timeSec),
                }));
              }}
              onUpdateLoop={(enabled, startSec, endSec) => {
                if (!activeProject) return;
                updateProject(activeProject.id, (p) => ({
                  ...p,
                  loopEnabled: enabled,
                  loopStartSec: startSec,
                  loopEndSec: endSec,
                }));
              }}
              onNavigate={setActiveSection}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'spectral' && (
            <SpectralEditorView
              project={activeProject}
              currentTimeSec={currentTimeSec}
              selection={selectedRegion}
              onSelectRegion={setSelectedRegion}
              onSeek={handleSeek}
              onAskAssistantForSelection={(sel) => {
                setPendingAssistantPrompt(
                  `Inspect the spectrogram selection from ${formatTimecode(sel.startSec)} to ${formatTimecode(
                    sel.endSec
                  )} (${formatHz(sel.lowHz)} to ${formatHz(sel.highHz)}) and recommend the best way to isolate or attenuate it.`
                );
                setActiveSection('assistant');
              }}
              onNavigate={setActiveSection}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'vocal' && (
            <VocalStudioView
              project={activeProject}
              currentTimeSec={currentTimeSec}
              onSeek={handleSeek}
              onNavigate={setActiveSection}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'drum' && (
            <DrumStudioView
              project={activeProject}
              currentTimeSec={currentTimeSec}
              onSeek={handleSeek}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'assistant' && (
            <AssistantView
              project={activeProject}
              fallbackMessages={generalAssistantMessages}
              workerStatus={workerStatus}
              selectedRegion={selectedRegion}
              pendingPrompt={pendingAssistantPrompt}
              onConsumePendingPrompt={() => setPendingAssistantPrompt(null)}
              onAppendMessage={(msg: AssistantMessage) => {
                if (!activeProject) {
                  setGeneralAssistantMessages((prev) => [...prev, msg]);
                  return;
                }
                updateProject(activeProject.id, (p) => ({
                  ...p,
                  assistantHistory: [...p.assistantHistory, msg],
                }));
              }}
              onQueuePlannedStep={handleQueuePlannedStep}
            />
          )}

          {activeSection === 'mixer' && (
            <MixerView
              project={activeProject}
              isPlaying={isPlaying}
              masterVolumeDb={masterVolumeDb}
              onMasterVolumeChange={(db) => {
                setMasterVolumeDb(db);
                audioEngine.setMasterVolumeDb(db);
              }}
              onUpdateTrack={handleUpdateTrack}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'export' && (
            <ExportCentreView
              project={activeProject}
              defaultSampleRate={settings.preferredSampleRate}
              onImportClick={() => globalImportRef.current?.click()}
            />
          )}

          {activeSection === 'models' && (
            <ModelManagerView
              workerStatus={workerStatus}
              onRefreshWorker={refreshWorkerStatus}
              refreshing={refreshingWorker}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            />
          )}
      </main>

      {/* Global hidden audio importer */}
      <input
        ref={globalImportRef}
        type="file"
        accept="audio/*,.wav,.aiff,.aif,.flac,.mp3,.m4a,.aac,.ogg"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleImportAdditionalStems(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border border-hairline-strong bg-slate-panel px-4 py-2.5 text-[12px] font-medium text-ink-primary shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
