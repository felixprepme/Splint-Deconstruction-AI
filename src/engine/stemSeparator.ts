import { TrackCategory } from '../types/studio';
import { fftRadix2 } from './dsp';

export interface SeparatedStemResult {
  key: string;
  label: string;
  category: TrackCategory;
  buffer: AudioBuffer;
  note: string;
}

export type BrowserSplitMode = 'full_6' | 'core_4' | 'mid_side';

function ifftRadix2(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  for (let i = 0; i < n; i++) imag[i] = -imag[i];
  fftRadix2(real, imag);
  const inv = 1 / n;
  for (let i = 0; i < n; i++) {
    real[i] *= inv;
    imag[i] = -imag[i] * inv;
  }
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Real time-frequency soft-mask DSP stem deconstruction running purely on decoded samples.
 * Combines:
 *  - True Mid / Side stereo field masking (center vs panned instruments/reverb)
 *  - Temporal vs spectral smoothness ratio for Harmonic / Percussive (HPSS-style) drum extraction
 *  - Smooth complementary frequency partitions that sum cleanly back to the original audio
 *
 * NOTE: Explicitly non-AI DSP decomposition — provides real phase-coherent playable stems
 * directly in the browser without faking neural Demucs/BS-RoFormer inference.
 */
export async function separateStemsInBrowserDsp(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  mode: BrowserSplitMode,
  onProgress?: (pct: number, stage: string) => void
): Promise<SeparatedStemResult[]> {
  const sr = source.sampleRate;
  const len = source.length;
  const isStereo = source.numberOfChannels >= 2;
  const srcL = source.getChannelData(0);
  const srcR = isStereo ? source.getChannelData(1) : srcL;

  if (mode === 'mid_side') {
    onProgress?.(40, 'Computing invertible Mid / Side matrix…');
    await yieldFrame();
    const mid = ctx.createBuffer(2, len, sr);
    const side = ctx.createBuffer(2, len, sr);
    const mL = mid.getChannelData(0);
    const mR = mid.getChannelData(1);
    const sL = side.getChannelData(0);
    const sR = side.getChannelData(1);
    for (let i = 0; i < len; i++) {
      const m = 0.5 * (srcL[i] + srcR[i]);
      const s = 0.5 * (srcL[i] - srcR[i]);
      mL[i] = m;
      mR[i] = m;
      sL[i] = s;
      sR[i] = -s;
    }
    onProgress?.(100, 'Done');
    return [
      {
        key: 'mid',
        label: 'Mid (Center)',
        category: 'mid',
        buffer: mid,
        note: 'Deterministic L+R stereo center matrix (non-AI DSP).',
      },
      {
        key: 'side',
        label: 'Side (Stereo)',
        category: 'side',
        buffer: side,
        note: 'Deterministic L-R stereo sides matrix (non-AI DSP).',
      },
    ];
  }

  const stemDefs: { key: string; label: string; category: TrackCategory; note: string }[] =
    mode === 'core_4'
      ? [
          {
            key: 'vocals',
            label: 'Vocals (DSP Center)',
            category: 'vocals',
            note: 'STFT center-weighted harmonic mask (220 Hz–4.8 kHz, non-AI preview).',
          },
          {
            key: 'drums',
            label: 'Drums (DSP Transient)',
            category: 'drums',
            note: 'STFT percussive onset/broadband flux mask (non-AI preview).',
          },
          {
            key: 'bass',
            label: 'Bass (DSP Low-End)',
            category: 'bass',
            note: 'STFT phase-coherent sub & bass partition (<220 Hz, non-AI preview).',
          },
          {
            key: 'other',
            label: 'Instruments / Other',
            category: 'other',
            note: 'Complementary harmonic & wide stereo residual (sums to original).',
          },
        ]
      : [
          {
            key: 'vocals',
            label: 'Vocals (DSP Center)',
            category: 'vocals',
            note: 'STFT center-weighted harmonic mask (260 Hz–4.5 kHz, non-AI preview).',
          },
          {
            key: 'drums',
            label: 'Drums (DSP Transient)',
            category: 'drums',
            note: 'STFT percussive flux/transient isolation mask (non-AI preview).',
          },
          {
            key: 'bass',
            label: 'Bass (DSP Low-End)',
            category: 'bass',
            note: 'STFT sub & bass partition (<190 Hz, non-AI preview).',
          },
          {
            key: 'guitar',
            label: 'Guitar / Mid-Harmonic',
            category: 'guitar',
            note: 'STFT stereo-wide mid-harmonic mask (260 Hz–3.2 kHz, non-AI preview).',
          },
          {
            key: 'piano',
            label: 'Keys / Upper-Harmonic',
            category: 'piano',
            note: 'STFT sustained upper-mid harmonic & air mask (3.2–10 kHz, non-AI preview).',
          },
          {
            key: 'other',
            label: 'Ambience / Residual',
            category: 'other',
            note: 'Complementary phase-accurate residual (all 6 stems sum cleanly back to original).',
          },
        ];

  const outBuffers = stemDefs.map(() => ctx.createBuffer(2, len, sr));
  const outL = outBuffers.map((b) => b.getChannelData(0));
  const outR = outBuffers.map((b) => b.getChannelData(1));

  // STFT Overlap-Add (Hann window, 75% overlap for artifact-free reconstruction)
  const fftSize = 1024;
  const hop = 256;
  const half = fftSize / 2;
  const hzPerBin = sr / fftSize;

  const hann = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    hann[i] = Math.sin((Math.PI * i) / fftSize); // sqrt-Hann COLA synthesis/analysis pair
  }

  const realL = new Float32Array(fftSize);
  const imagL = new Float32Array(fftSize);
  const realR = new Float32Array(fftSize);
  const imagR = new Float32Array(fftSize);
  const tmpReal = new Float32Array(fftSize);
  const tmpImag = new Float32Array(fftSize);

  const prevMag = new Float32Array(half + 1);
  const smoothMag = new Float32Array(half + 1);
  const winNorm = new Float32Array(len);

  const totalFrames = Math.ceil((len + fftSize) / hop);
  const masks = stemDefs.map(() => new Float32Array(half + 1));

  onProgress?.(5, 'Running STFT spectral mask decomposition…');
  await yieldFrame();

  for (let f = 0; f < totalFrames; f++) {
    const start = f * hop - half;

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      const w = hann[i];
      if (idx >= 0 && idx < len) {
        realL[i] = srcL[idx] * w;
        realR[i] = srcR[idx] * w;
      } else {
        realL[i] = 0;
        realR[i] = 0;
      }
      imagL[i] = 0;
      imagR[i] = 0;
    }

    fftRadix2(realL, imagL);
    fftRadix2(realR, imagR);

    // Compute complementary soft masks for each bin (0..Nyquist)
    for (let b = 0; b <= half; b++) {
      const freq = b * hzPerBin;
      const rL = realL[b];
      const iL = imagL[b];
      const rR = realR[b];
      const iR = imagR[b];

      const midRe = 0.5 * (rL + rR);
      const midIm = 0.5 * (iL + iR);
      const sideRe = 0.5 * (rL - rR);
      const sideIm = 0.5 * (iL - iR);

      const midMag = Math.hypot(midRe, midIm);
      const sideMag = Math.hypot(sideRe, sideIm);
      const totalMag = midMag + sideMag + 1e-8;
      const centerRatio = midMag / totalMag; // 1 = dead center, 0 = pure wide stereo

      // Temporal harmonic vs percussive feature
      const prev = prevMag[b];
      const mag = 0.5 * (Math.hypot(rL, iL) + Math.hypot(rR, iR));
      const temporalJump = Math.max(0, mag - prev) / (mag + prev + 1e-6);
      const smooth = 0.82 * smoothMag[b] + 0.18 * mag;
      const harmRatio = smooth / (smooth + Math.abs(mag - smooth) * 2.1 + 1e-6);
      const percScore = Math.max(0, Math.min(1, temporalJump * 1.9 + (1 - harmRatio) * 0.55));

      prevMag[b] = mag;
      smoothMag[b] = smooth;

      // Bass partition (smooth complementary crossover)
      const bassLimit = mode === 'core_4' ? 210 : 190;
      const bassW = 1 - smoothstep(bassLimit - 45, bassLimit + 55, freq);
      const nonBass = 1 - bassW;

      // Percussive / Drums mask (broadband transients + upper air snaps)
      const drumEnv = smoothstep(0.32, 0.72, percScore) * (freq < 90 ? 0.25 : 0.88) * nonBass;

      // Vocal center harmonic band
      const vLow = smoothstep(200, 320, freq);
      const vHigh = 1 - smoothstep(3800, 5600, freq);
      const vCenter = smoothstep(0.56, 0.84, centerRatio);
      const vHarm = smoothstep(0.28, 0.65, harmRatio);
      const vocalW = vLow * vHigh * vCenter * vHarm * (1 - drumEnv) * nonBass;

      if (mode === 'core_4') {
        masks[0][b] = vocalW;
        masks[1][b] = drumEnv * (1 - vocalW * 0.3);
        masks[2][b] = bassW;
        const used = masks[0][b] + masks[1][b] + masks[2][b];
        if (used > 1) {
          const inv = 1 / used;
          masks[0][b] *= inv;
          masks[1][b] *= inv;
          masks[2][b] *= inv;
          masks[3][b] = 0;
        } else {
          masks[3][b] = 1 - used;
        }
      } else {
        // 6-stem complementary soft partition
        const gBand = smoothstep(230, 380, freq) * (1 - smoothstep(2600, 3800, freq));
        const pBand = smoothstep(2600, 3800, freq) * (1 - smoothstep(9500, 14000, freq));
        const wideScore = 1 - smoothstep(0.52, 0.82, centerRatio);

        const guitarW = gBand * (0.45 + 0.55 * wideScore) * vHarm * (1 - drumEnv) * (1 - vocalW) * nonBass;
        const pianoW = pBand * vHarm * (1 - drumEnv) * (1 - vocalW) * nonBass * 0.85;

        masks[0][b] = vocalW;
        masks[1][b] = drumEnv;
        masks[2][b] = bassW;
        masks[3][b] = guitarW;
        masks[4][b] = pianoW;

        const used = masks[0][b] + masks[1][b] + masks[2][b] + masks[3][b] + masks[4][b];
        if (used > 1) {
          const inv = 1 / used;
          for (let s = 0; s < 5; s++) masks[s][b] *= inv;
          masks[5][b] = 0;
        } else {
          masks[5][b] = 1 - used;
        }
      }
    }

    // Reconstruct each stem via inverse FFT + COLA overlap-add
    for (let s = 0; s < stemDefs.length; s++) {
      const m = masks[s];
      // Left channel
      for (let b = 0; b <= half; b++) {
        const w = m[b];
        tmpReal[b] = realL[b] * w;
        tmpImag[b] = imagL[b] * w;
        if (b > 0 && b < half) {
          tmpReal[fftSize - b] = realL[fftSize - b] * w;
          tmpImag[fftSize - b] = imagL[fftSize - b] * w;
        }
      }
      ifftRadix2(tmpReal, tmpImag);
      const tgtL = outL[s];
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        if (idx >= 0 && idx < len) {
          tgtL[idx] += tmpReal[i] * hann[i];
        }
      }

      // Right channel
      for (let b = 0; b <= half; b++) {
        const w = m[b];
        tmpReal[b] = realR[b] * w;
        tmpImag[b] = imagR[b] * w;
        if (b > 0 && b < half) {
          tmpReal[fftSize - b] = realR[fftSize - b] * w;
          tmpImag[fftSize - b] = imagR[fftSize - b] * w;
        }
      }
      ifftRadix2(tmpReal, tmpImag);
      const tgtR = outR[s];
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        if (idx >= 0 && idx < len) {
          tgtR[idx] += tmpReal[i] * hann[i];
        }
      }
    }

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      if (idx >= 0 && idx < len) {
        winNorm[idx] += hann[i] * hann[i];
      }
    }

    // Yield periodically to keep DAW UI silky responsive
    if (f % 160 === 0) {
      const pct = Math.min(96, Math.round(5 + (f / totalFrames) * 90));
      onProgress?.(pct, `Separating STFT frame ${f} / ${totalFrames}…`);
      await yieldFrame();
    }
  }

  // Normalize overlap-add synthesis window gain
  for (let i = 0; i < len; i++) {
    const norm = winNorm[i] > 1e-4 ? 1 / winNorm[i] : 1;
    for (let s = 0; s < stemDefs.length; s++) {
      outL[s][i] = Math.max(-1, Math.min(1, outL[s][i] * norm));
      outR[s][i] = Math.max(-1, Math.min(1, outR[s][i] * norm));
    }
  }

  onProgress?.(100, 'Stems ready');
  return stemDefs.map((def, i) => ({
    key: def.key,
    label: def.label,
    category: def.category,
    buffer: outBuffers[i],
    note: def.note,
  }));
}
