import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const JOB_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

function getValidatedWorkerBaseUrl(): string | null {
  const raw = process.env.SPLINT_WORKER_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'splint-deconstruction-ai-host',
    assistantConfigured: Boolean(ai),
    workerConfigured: Boolean(getValidatedWorkerBaseUrl()),
  });
});

app.get('/api/worker/status', async (_req: Request, res: Response) => {
  const workerBase = getValidatedWorkerBaseUrl();
  if (!workerBase) {
    res.json({
      connected: false,
      mode: 'browser_preview',
      reason: 'No local Python/PyTorch separation worker configured (SPLINT_WORKER_URL is unset).',
      hardware: null,
      availableModels: [],
      endpointLabel: null,
    });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const response = await fetch(`${workerBase}/v1/status`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      res.json({
        connected: false,
        mode: 'worker_error',
        reason: `Worker responded with HTTP ${response.status}.`,
        hardware: null,
        availableModels: [],
        endpointLabel: workerBase,
      });
      return;
    }
    const data = await response.json();
    res.json({
      connected: true,
      mode: 'native_python_worker',
      reason: null,
      hardware: data.hardware ?? null,
      availableModels: Array.isArray(data.models) ? data.models : [],
      endpointLabel: workerBase,
    });
  } catch {
    res.json({
      connected: false,
      mode: 'worker_unreachable',
      reason: `Could not reach local worker at ${workerBase}. Verify python/worker.py is running.`,
      hardware: null,
      availableModels: [],
      endpointLabel: workerBase,
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.post('/api/worker/jobs', async (req: Request, res: Response) => {
  const workerBase = getValidatedWorkerBaseUrl();
  if (!workerBase) {
    res.status(503).json({
      error:
        'Neural separation backend is not connected. Configure SPLINT_WORKER_URL to point to the local Python/PyTorch FastAPI worker to run genuine AI stem extraction.',
      code: 'WORKER_NOT_CONFIGURED',
    });
    return;
  }

  const { modelId, profile, targetStems, parentTrackId, sourceFileName, sampleRate } = req.body ?? {};
  if (typeof modelId !== 'string' || typeof profile !== 'string' || !Array.isArray(targetStems)) {
    res.status(400).json({ error: 'Invalid separation job request payload.' });
    return;
  }

  const safePayload = {
    model_id: modelId.slice(0, 80),
    profile: profile.slice(0, 40),
    target_stems: targetStems.filter((s): s is string => typeof s === 'string').slice(0, 24),
    parent_track_id: typeof parentTrackId === 'string' ? parentTrackId.slice(0, 80) : null,
    source_file_name: typeof sourceFileName === 'string' ? sourceFileName.slice(0, 240) : null,
    sample_rate: typeof sampleRate === 'number' && Number.isFinite(sampleRate) ? sampleRate : 44100,
  };

  try {
    const response = await fetch(`${workerBase}/v1/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(safePayload),
    });
    const data = await response.json().catch(() => ({}));
    res.status(response.status).json(data);
  } catch {
    res.status(502).json({
      error: 'Failed to communicate with local Python/PyTorch worker.',
      code: 'WORKER_UNREACHABLE',
    });
  }
});

app.post('/api/worker/separate', async (req: Request, res: Response) => {
  const workerBase = getValidatedWorkerBaseUrl();
  if (!workerBase) {
    res.status(503).json({
      error:
        'Neural separation backend is not connected. Set SPLINT_WORKER_URL to your local Python/PyTorch worker (python/worker.py) for studio-clean isolated Demucs stems.',
      code: 'WORKER_NOT_CONFIGURED',
    });
    return;
  }

  const contentType = req.headers['content-type'] || 'application/octet-stream';
  try {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const MAX_BYTES = 150 * 1024 * 1024; // 150 MB guard
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BYTES) {
        res.status(413).json({ error: 'Audio upload exceeds 150 MB limit.' });
        return;
      }
      chunks.push(buf);
    }
    const rawBody = Buffer.concat(chunks);
    const response = await fetch(`${workerBase}/v1/separate`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: rawBody,
    });
    const data = await response.json().catch(() => ({}));
    res.status(response.status).json(data);
  } catch {
    res.status(502).json({
      error: 'Failed to upload audio to local Python/PyTorch worker.',
      code: 'WORKER_UNREACHABLE',
    });
  }
});

app.get('/api/worker/jobs/:jobId', async (req: Request, res: Response) => {
  const workerBase = getValidatedWorkerBaseUrl();
  const { jobId } = req.params;
  if (!workerBase) {
    res.status(503).json({ error: 'Neural worker not configured.' });
    return;
  }
  if (!JOB_ID_PATTERN.test(jobId)) {
    res.status(400).json({ error: 'Invalid job identifier.' });
    return;
  }
  try {
    const response = await fetch(`${workerBase}/v1/jobs/${encodeURIComponent(jobId)}`);
    const data = await response.json().catch(() => ({}));
    res.status(response.status).json(data);
  } catch {
    res.status(502).json({ error: 'Failed to query worker job status.' });
  }
});

app.get('/api/worker/jobs/:jobId/stems/:stemName', async (req: Request, res: Response) => {
  const workerBase = getValidatedWorkerBaseUrl();
  const { jobId, stemName } = req.params;
  if (!workerBase) {
    res.status(503).json({ error: 'Neural worker not configured.' });
    return;
  }
  if (!JOB_ID_PATTERN.test(jobId) || !JOB_ID_PATTERN.test(stemName)) {
    res.status(400).json({ error: 'Invalid job or stem identifier.' });
    return;
  }
  try {
    const response = await fetch(
      `${workerBase}/v1/jobs/${encodeURIComponent(jobId)}/stems/${encodeURIComponent(stemName)}`
    );
    if (!response.ok) {
      res.status(response.status).json({ error: 'Stem file not available from worker.' });
      return;
    }
    const arrayBuf = await response.arrayBuffer();
    res.setHeader('Content-Type', 'audio/wav');
    res.send(Buffer.from(arrayBuf));
  } catch {
    res.status(502).json({ error: 'Failed to fetch stem WAV from local worker.' });
  }
});

const ASSISTANT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Concise, technically accurate studio engineering response.',
    },
    feasibility: {
      type: 'string',
      enum: ['feasible', 'requires_worker', 'ambiguous', 'unsupported'],
      description: 'Whether this separation instruction can run immediately or requires a local neural worker or clarification.',
    },
    clarifyingQuestion: {
      type: 'string',
      description: 'Empty string if clear; otherwise a targeted clarification question.',
    },
    recommendedPipeline: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stage: { type: 'integer' },
          sourceParent: { type: 'string' },
          targetElement: { type: 'string' },
          modelId: { type: 'string' },
          modelName: { type: 'string' },
          profile: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['stage', 'sourceParent', 'targetElement', 'modelId', 'modelName', 'profile', 'notes'],
      },
    },
    confidenceNote: {
      type: 'string',
      description: 'Honest technical note on separation bleed, limits, and whether neural inference is currently available.',
    },
    suggestedFollowUps: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'reply',
    'feasibility',
    'clarifyingQuestion',
    'recommendedPipeline',
    'confidenceNote',
    'suggestedFollowUps',
  ],
};

app.post('/api/assistant', async (req: Request, res: Response) => {
  if (!ai) {
    res.status(503).json({
      error: 'Assistant service is not configured on this server. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const { prompt, context } = req.body ?? {};
  if (typeof prompt !== 'string' || prompt.trim().length === 0) {
    res.status(400).json({ error: 'Prompt must be a non-empty string.' });
    return;
  }
  if (prompt.length > 2000) {
    res.status(400).json({ error: 'Prompt exceeds maximum length (2000 characters).' });
    return;
  }

  const safeContext = {
    projectName: typeof context?.projectName === 'string' ? context.projectName.slice(0, 120) : 'Untitled Session',
    hasAudio: Boolean(context?.hasAudio),
    durationSec: typeof context?.durationSec === 'number' ? Number(context.durationSec.toFixed(2)) : null,
    sampleRate: typeof context?.sampleRate === 'number' ? context.sampleRate : null,
    bpm: typeof context?.bpm === 'number' ? context.bpm : null,
    keySignature: typeof context?.keySignature === 'string' ? context.keySignature.slice(0, 40) : null,
    existingTracks: Array.isArray(context?.existingTracks)
      ? context.existingTracks.filter((t: unknown): t is string => typeof t === 'string').slice(0, 32)
      : [],
    selectedSpectralRegion:
      context?.selectedSpectralRegion && typeof context.selectedSpectralRegion === 'object'
        ? {
            startSec: Number(context.selectedSpectralRegion.startSec || 0),
            endSec: Number(context.selectedSpectralRegion.endSec || 0),
            lowHz: Number(context.selectedSpectralRegion.lowHz || 0),
            highHz: Number(context.selectedSpectralRegion.highHz || 0),
          }
        : null,
    workerConnected: Boolean(getValidatedWorkerBaseUrl() && context?.workerConnected),
  };

  const systemInstruction = `You are SPLINT AI, the workflow planning and audio engineering assistant inside Splint Deconstruction AI.
CRITICAL TRUTHFULNESS RULES:
1. You NEVER perform audio separation yourself and NEVER receive raw audio files. Audio stays local for privacy.
2. You plan concrete, recursive separation pipelines using the real model registry:
   - "htdemucs-ft" (HTDemucs Fine-Tuned v4): vocals, drums, bass, other (44.1 kHz, MIT license)
   - "htdemucs-6s" (HTDemucs 6-Stem): vocals, drums, bass, guitar, piano, other (44.1 kHz, MIT license)
   - "bs-roformer-vocal" (BS-RoFormer ViperX 1297): vocals, instrumental (44.1 kHz, MIT license)
   - "mdx-net-inst-hq3" (MDX-Net Inst HQ3): vocals, instrumental (44.1 kHz, MIT license)
   - "drumsep-mdx" (DrumSep Specialist): kick, snare, hats, toms, ride, crash (recursive child of drums stem)
   - "karaoke-mel-roformer" (Mel-Band RoFormer Karaoke): lead_vocal, backing_vocals (recursive child of vocals stem)
   - "open-unmix-umx" (Open-Unmix UMX-L): vocals, drums, bass, other (44.1 kHz, MIT license)
   - "dsp-mid-side" (Built-in Client DSP Mid/Side): mid, side (NON-AI stereo matrix, available locally without Python worker)
3. If workerConnected is false, ANY neural model step must set feasibility to "requires_worker" (or "ambiguous" if the request is unclear). Never claim audio has been extracted or isolated.
4. Explain phase bleed, harmonic overlap, and realistic expectations honestly (for example, separating reverb tails, individual notes from dense polyphony, or synth bass vs sub-bass has real limitations).
5. Use plain professional audio engineering tone. Keep reply under 140 words. Keep suggestedFollowUps to 2-3 concise actionable prompts.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: JSON.stringify({
        userInstruction: prompt.trim(),
        sessionContext: safeContext,
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ASSISTANT_RESPONSE_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Assistant returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json(parsed);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Assistant request failed.';
    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
      res.status(401).json({
        error: 'The configured API key was rejected. Check Settings > Secrets in AI Studio.',
      });
      return;
    }
    res.status(502).json({ error: `SPLINT AI planning error: ${message}` });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Splint Deconstruction AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
