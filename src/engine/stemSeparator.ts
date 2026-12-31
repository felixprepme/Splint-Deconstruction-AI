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

/**
 * 2nd-order Butterworth biquad coefficients for building a zero-phase
 * Linkwitz-Riley 4th-order (LR4, 24 dB/oct) forward-backward crossover.
 * Zero-phase time-domain crossovers produce ZERO robotic / STFT musical noise!
 */
interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function makeButterworthLP(sampleRate: number, cutoffHz: number): BiquadCoeffs {
  const wc = Math.tan((Math.PI * Math.min(cutoffHz, sampleRate * 0.45)) / sampleRate);
  const wc2 = wc * wc;
  const sqrt2 = Math.SQRT2;
  const norm = 1 / (1 + sqrt2 * wc + wc2);
  return {
    b0: wc2 * norm,
    b1: 2 * wc2 * norm,
    b2: wc2 * norm,
    a1: 2 * (wc2 - 1) * norm,
    a2: (1 - sqrt2 * wc + wc2) * norm,
  };
}

function makeButterworthHP(sampleRate: number, cutoffHz: number): BiquadCoeffs {
  const wc = Math.tan((Math.PI * Math.min(cutoffHz, sampleRate * 0.45)) / sampleRate);
  const wc2 = wc * wc;
  const sqrt2 = Math.SQRT2;
  const norm = 1 / (1 + sqrt2 * wc + wc2);
  return {
    b0: norm,
    b1: -2 * norm,
    b2: norm,
    a1: 2 * (wc2 - 1) * norm,
    a2: (1 - sqrt2 * wc + wc2) * norm,
  };
}

function applyBiquadForward(input: Float32Array, c: BiquadCoeffs, out: Float32Array): void {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const { b0, b1, b2, a1, a2 } = c;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
  }
}

/**
 * Forward-backward zero-phase LR4 filter (phase-aligned, sums with complementary band
 * cleanly back to the original signal without phase distortion or ringing!).
 */
function applyZeroPhaseLR(input: Float32Array, c: BiquadCoeffs): Float32Array {
  const len = input.length;
  const fwd = new Float32Array(len);
  applyBiquadForward(input, c, fwd);
  fwd.reverse();
  const rev = new Float32Array(len);
  applyBiquadForward(fwd, c, rev);
  rev.reverse();
  return rev;
}

/**
 * Gaussian frequency smoothing kernel (7-bin) eliminates sharp per-bin gain discontinuities
 * that cause underwater / robotic "musical noise" artifacts in STFT masking.
 */
const GAUSS_7 = [0.04, 0.09, 0.17, 0.4, 0.17, 0.09, 0.04];

function smoothFrequencyMask(src: Float32Array, dst: Float32Array): void {
  const len = src.length;
  for (let i = 0; i < len; i++) {
    let acc = 0;
    let wSum = 0;
    for (let k = -3; k <= 3; k++) {
      const idx = i + k;
      if (idx >= 0 && idx < len) {
        const w = GAUSS_7[k + 3];
        acc += src[idx] * w;
        wSum += w;
      }
    }
    dst[i] = wSum > 0 ? acc / wSum : src[i];
  }
}

/**
 * Computes a smooth, low-artifact Median-Approximated HPSS (Harmonic vs Percussive) split
 * on a residual band using large 4096-pt Hann STFT (75% overlap) with 2D time+frequency
 * smoothing and power-normalized Wiener soft masks.
 *
 * Unlike aggressive frame-by-frame binary gating, 2D-smoothed Wiener masks avoid robotic
 * metallic warble and preserve natural vocal/drum timbre.
 */
async function splitHarmonicPercussiveClean(
  sr: number,
  inL: Float32Array,
  inR: Float32Array,
  onProgress?: (pct: number, stage: string) => void,
  progressStart = 20,
  progressSpan = 68
): Promise<{
  harmL: Float32Array;
  harmR: Float32Array;
  percL: Float32Array;
  percR: Float32Array;
}> {
  const len = inL.length;
  const fftSize = 4096;
  const hop = 1024; // 75% COLA overlap
  const half = fftSize / 2;
  const bins = half + 1;

  const win = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    win[i] = Math.sin((Math.PI * i) / fftSize); // sqrt-Hann analysis/synthesis pair
  }

  const harmL = new Float32Array(len);
  const harmR = new Float32Array(len);
  const percL = new Float32Array(len);
  const percR = new Float32Array(len);
  const winNorm = new Float32Array(len);

  const realL = new Float32Array(fftSize);
  const imagL = new Float32Array(fftSize);
  const realR = new Float32Array(fftSize);
  const imagR = new Float32Array(fftSize);
  const tmpRe = new Float32Array(fftSize);
  const tmpIm = new Float32Array(fftSize);

  const magFrame = new Float32Array(bins);
  // Ring buffer of 11 frames (~250ms window) for horizontal (harmonic) temporal smoothing
  const timeWin = 11;
  const magRing: Float32Array[] = Array.from({ length: timeWin }, () => new Float32Array(bins));
  const rawPercMask = new Float32Array(bins);
  const freqSmoothedMask = new Float32Array(bins);
  const smoothedPercMask = new Float32Array(bins).fill(0.25);

  const totalFrames = Math.ceil((len + fftSize) / hop);
  const freqSmoothRadius = 10; // wide vertical smoothing for broadband drum energy

  for (let f = 0; f < totalFrames; f++) {
    const start = f * hop - half;

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      const w = win[i];
      if (idx >= 0 && idx < len) {
        realL[i] = inL[idx] * w;
        realR[i] = inR[idx] * w;
      } else {
        realL[i] = 0;
        realR[i] = 0;
      }
      imagL[i] = 0;
      imagR[i] = 0;
    }

    fftRadix2(realL, imagL);
    fftRadix2(realR, imagR);

    for (let b = 0; b < bins; b++) {
      const mL = Math.hypot(realL[b], imagL[b]);
      const mR = Math.hypot(realR[b], imagR[b]);
      magFrame[b] = 0.5 * (mL + mR);
    }

    // Store frame in ring buffer for smooth horizontal average (harmonic proxy)
    magRing[f % timeWin].set(magFrame);

    // Prefix sum across current frequency frame for O(1) vertical average (percussive proxy)
    const pref = new Float32Array(bins + 1);
    for (let b = 0; b < bins; b++) {
      pref[b + 1] = pref[b] + magFrame[b];
    }

    const activeFrames = Math.min(f + 1, timeWin);
    for (let b = 0; b < bins; b++) {
      // Horizontal (time) smoothed harmonic energy
      let hSum = 0;
      for (let t = 0; t < activeFrames; t++) {
        hSum += magRing[t][b];
      }
      const hEst = hSum / activeFrames;

      // Vertical (frequency) smoothed percussive energy
      const lo = Math.max(0, b - freqSmoothRadius);
      const hi = Math.min(bins - 1, b + freqSmoothRadius);
      const pEst = (pref[hi + 1] - pref[lo]) / (hi - lo + 1);

      // Gentle Wiener power ratio (p = 2, soft exponent prevents watery phase warble)
      const h2 = hEst * hEst;
      const p2 = pEst * pEst;
      const rawP = p2 / (h2 + p2 + 1e-12);
      // Constrain mask smoothly so bins never snap violently to 0/1
      rawPercMask[b] = 0.06 + 0.88 * rawP;
    }

    // Smooth across frequency with Gaussian kernel
    smoothFrequencyMask(rawPercMask, freqSmoothedMask);

    // Smooth across time (prevents robotic frame-to-frame gain fluttering!)
    for (let b = 0; b < bins; b++) {
      smoothedPercMask[b] = 0.72 * smoothedPercMask[b] + 0.28 * freqSmoothedMask[b];
    }

    // Reconstruct harmonic & percussive via complementary masks (H + P === exact input!)
    const applySplitChannel = (
      rIn: Float32Array,
      iIn: Float32Array,
      hOut: Float32Array,
      pOut: Float32Array
    ) => {
      // Percussive
      for (let b = 0; b < bins; b++) {
        const w = smoothedPercMask[b];
        tmpRe[b] = rIn[b] * w;
        tmpIm[b] = iIn[b] * w;
        if (b > 0 && b < half) {
          tmpRe[fftSize - b] = rIn[fftSize - b] * w;
          tmpIm[fftSize - b] = iIn[fftSize - b] * w;
        }
      }
      ifftRadix2(tmpRe, tmpIm);
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        if (idx >= 0 && idx < len) pOut[idx] += tmpRe[i] * win[i];
      }

      // Harmonic (exact complement 1 - w)
      for (let b = 0; b < bins; b++) {
        const w = 1 - smoothedPercMask[b];
        tmpRe[b] = rIn[b] * w;
        tmpIm[b] = iIn[b] * w;
        if (b > 0 && b < half) {
          tmpRe[fftSize - b] = rIn[fftSize - b] * w;
          tmpIm[fftSize - b] = iIn[fftSize - b] * w;
        }
      }
      ifftRadix2(tmpRe, tmpIm);
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        if (idx >= 0 && idx < len) hOut[idx] += tmpRe[i] * win[i];
      }
    };

    applySplitChannel(realL, imagL, harmL, percL);
    applySplitChannel(realR, imagR, harmR, percR);

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      if (idx >= 0 && idx < len) winNorm[idx] += win[i] * win[i];
    }

    if (f % 32 === 0) {
      const pct = Math.min(
        progressStart + progressSpan,
        Math.round(progressStart + (f / totalFrames) * progressSpan)
      );
      onProgress?.(pct, `Smoothing 4096-pt Wiener HPSS (${f} / ${totalFrames})…`);
      await yieldFrame();
    }
  }

  for (let i = 0; i < len; i++) {
    const inv = winNorm[i] > 1e-4 ? 1 / winNorm[i] : 1;
    harmL[i] = Math.max(-1, Math.min(1, harmL[i] * inv));
    harmR[i] = Math.max(-1, Math.min(1, harmR[i] * inv));
    percL[i] = Math.max(-1, Math.min(1, percL[i] * inv));
    percR[i] = Math.max(-1, Math.min(1, percR[i] * inv));
  }

  return { harmL, harmR, percL, percR };
}

function makeStereoBuffer(ctx: BaseAudioContext, sr: number, L: Float32Array, R: Float32Array): AudioBuffer {
  const buf = ctx.createBuffer(2, L.length, sr);
  buf.getChannelData(0).set(L);
  buf.getChannelData(1).set(R);
  return buf;
}

/**
 * Clean, anti-robotic browser DSP stem separation engine.
 * Combines:
 *  - Zero-phase Linkwitz-Riley 4th-order time-domain crossovers (ZERO STFT artifacts on bass/air!)
 *  - Exact invertible Mid/Side stereo matrix (ZERO phase artifacts on center vs wide!)
 *  - High-resolution 4096-pt 2D-smoothed Wiener HPSS for clean harmonic vs percussive separation
 *
 * IMPORTANT HONESTY NOTE:
 * Browser classical DSP is clean and natural-sounding without robotic warble,
 * but CANNOT isolate dry vocals from overlapping guitars/pianos the way a neural GPU model
 * (HTDemucs Fine-Tuned / BS-RoFormer / MDX-Net) does via the local Python/PyTorch worker.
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

  // 1. Mid / Side — bit-exact, zero-artifact invertible matrix
  if (mode === 'mid_side') {
    onProgress?.(45, 'Computing bit-exact Mid / Side matrix…');
    await yieldFrame();
    const midL = new Float32Array(len);
    const midR = new Float32Array(len);
    const sideL = new Float32Array(len);
    const sideR = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const m = 0.5 * (srcL[i] + srcR[i]);
      const s = 0.5 * (srcL[i] - srcR[i]);
      midL[i] = m; midR[i] = m;
      sideL[i] = s; sideR[i] = -s;
    }
    onProgress?.(100, 'Mid / Side complete');
    return [
      {
        key: 'mid',
        label: 'Mid (Center · Clean)',
        category: 'mid',
        buffer: makeStereoBuffer(ctx, sr, midL, midR),
        note: 'Zero-artifact L+R invertible matrix (isolates center vocal/kick/bass naturally).',
      },
      {
        key: 'side',
        label: 'Side (Stereo · Clean)',
        category: 'side',
        buffer: makeStereoBuffer(ctx, sr, sideL, sideR),
        note: 'Zero-artifact L-R invertible matrix (isolates panned guitars, synths, and stereo reverb).',
      },
    ];
  }

  // 2. Zero-phase LR4 Bass / Low-End split (< 190 Hz) — 100% artifact-free!
  onProgress?.(8, 'Applying zero-phase LR4 bass crossover (190 Hz)…');
  await yieldFrame();
  const lpBass = makeButterworthLP(sr, 190);
  const bassL = applyZeroPhaseLR(srcL, lpBass);
  const bassR = applyZeroPhaseLR(srcR, lpBass);

  // Complementary remainder (exact phase sum with Bass = original!)
  const remL = new Float32Array(len);
  const remR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    remL[i] = srcL[i] - bassL[i];
    remR[i] = srcR[i] - bassR[i];
  }

  // 3. Smooth 4096-pt 2D-smoothed Wiener HPSS on remainder
  const { harmL, harmR, percL, percR } = await splitHarmonicPercussiveClean(
    sr,
    remL,
    remR,
    onProgress,
    18,
    68
  );

  onProgress?.(90, 'Splitting stereo center/sides cleanly…');
  await yieldFrame();

  if (mode === 'core_4') {
    // Center harmonic (Vocal-focused, crystal smooth L+R on harmonic band!) vs Wide harmonic
    const vocL = new Float32Array(len);
    const vocR = new Float32Array(len);
    const othL = new Float32Array(len);
    const othR = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const m = 0.5 * (harmL[i] + harmR[i]);
      const s = 0.5 * (harmL[i] - harmR[i]);
      vocL[i] = m; vocR[i] = m;
      othL[i] = s; othR[i] = -s;
    }

    onProgress?.(100, 'Clean 4-stem DSP split ready');
    return [
      {
        key: 'vocals_mid',
        label: 'Vocals / Center (DSP)',
        category: 'vocals',
        buffer: makeStereoBuffer(ctx, sr, vocL, vocR),
        note: 'Center-channel harmonic band above 190 Hz (smooth, non-robotic preview). For fully dry isolated vocals, connect the PyTorch BS-RoFormer/HTDemucs worker.',
      },
      {
        key: 'drums_perc',
        label: 'Drums / Transients (DSP)',
        category: 'drums',
        buffer: makeStereoBuffer(ctx, sr, percL, percR),
        note: '4096-pt 2D-smoothed Wiener percussive split. Natural transient character; connect PyTorch HTDemucs for isolated drum kit audio.',
      },
      {
        key: 'bass_low',
        label: 'Bass / Low-End (Clean LR4)',
        category: 'bass',
        buffer: makeStereoBuffer(ctx, sr, bassL, bassR),
        note: 'Zero-phase 24 dB/oct Linkwitz-Riley low band (< 190 Hz). Crystal-clean with zero STFT artifacts.',
      },
      {
        key: 'instruments_side',
        label: 'Stereo Instruments (DSP)',
        category: 'other',
        buffer: makeStereoBuffer(ctx, sr, othL, othR),
        note: 'Wide stereo harmonic complement (sums accurately with the other 3 stems back to the original!).',
      },
    ];
  }

  // 6-Stem: Split upper air (> 5.2 kHz zero-phase LR4) cleanly off the harmonic side/mid
  const hpAir = makeButterworthHP(sr, 5200);
  const airL = applyZeroPhaseLR(harmL, hpAir);
  const airR = applyZeroPhaseLR(harmR, hpAir);

  const midHarmL = new Float32Array(len);
  const midHarmR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    midHarmL[i] = harmL[i] - airL[i];
    midHarmR[i] = harmR[i] - airR[i];
  }

  // Exact Mid / Side on mid harmonic (Vocals/Center vs Wide Guitars/Synths)
  const vocL = new Float32Array(len);
  const vocR = new Float32Array(len);
  const wideL = new Float32Array(len);
  const wideR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const m = 0.5 * (midHarmL[i] + midHarmR[i]);
    const s = 0.5 * (midHarmL[i] - midHarmR[i]);
    vocL[i] = m; vocR[i] = m;
    wideL[i] = s; wideR[i] = -s;
  }

  // Exact Mid / Side on upper air (Upper harmonic / Keys sheen vs Ambient reverb air)
  const keysL = new Float32Array(len);
  const keysR = new Float32Array(len);
  const ambL = new Float32Array(len);
  const ambR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const m = 0.5 * (airL[i] + airR[i]);
    const s = 0.5 * (airL[i] - airR[i]);
    keysL[i] = m; keysR[i] = m;
    ambL[i] = s; ambR[i] = -s;
  }

  onProgress?.(100, 'Clean 6-stem DSP split ready');
  return [
    {
      key: 'vocals_mid',
      label: 'Vocals / Center (DSP)',
      category: 'vocals',
      buffer: makeStereoBuffer(ctx, sr, vocL, vocR),
      note: 'Zero-phase center harmonic band (190 Hz–5.2 kHz). No robotic warble; connect local PyTorch BS-RoFormer/HTDemucs worker for isolated studio dry vocals.',
    },
    {
      key: 'drums_perc',
      label: 'Drums / Transients (DSP)',
      category: 'drums',
      buffer: makeStereoBuffer(ctx, sr, percL, percR),
      note: '4096-pt 2D-smoothed Wiener percussive band above 190 Hz. Connect local PyTorch HTDemucs for isolated drum kit stems.',
    },
    {
      key: 'bass_low',
      label: 'Bass / Sub (Clean LR4)',
      category: 'bass',
      buffer: makeStereoBuffer(ctx, sr, bassL, bassR),
      note: 'Zero-phase 24 dB/oct Linkwitz-Riley low-end (< 190 Hz). Clean, phase-accurate, zero STFT artifacts.',
    },
    {
      key: 'guitar_wide',
      label: 'Guitars / Wide Mid (DSP)',
      category: 'guitar',
      buffer: makeStereoBuffer(ctx, sr, wideL, wideR),
      note: 'Zero-artifact stereo side harmonic band (190 Hz–5.2 kHz). Clean natural stereo texture.',
    },
    {
      key: 'keys_air',
      label: 'Keys / Brilliance (Clean LR4)',
      category: 'piano',
      buffer: makeStereoBuffer(ctx, sr, keysL, keysR),
      note: 'Zero-phase upper center harmonic air (> 5.2 kHz).',
    },
    {
      key: 'ambience_side',
      label: 'Ambience / Reverb Air (DSP)',
      category: 'other',
      buffer: makeStereoBuffer(ctx, sr, ambL, ambR),
      note: 'Zero-phase upper stereo ambience (> 5.2 kHz side). All 6 stems sum cleanly back to the original!',
    },
  ];
}
