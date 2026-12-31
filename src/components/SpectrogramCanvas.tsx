import { useEffect, useRef, useState } from 'react';
import { SpectrogramData } from '../engine/dsp';
import { SpectralSelection } from '../types/studio';
import { formatHz, formatShortTime } from '../engine/format';

interface SpectrogramCanvasProps {
  data: SpectrogramData | null;
  height?: number;
  currentTimeSec: number;
  selection: SpectralSelection | null;
  onSelect: (sel: SpectralSelection | null) => void;
  onSeek: (timeSec: number) => void;
  gainFloorDb?: number;
}

const MIN_FREQ_HZ = 25;

function dbToStudioRgb(db: number, floorDb: number): [number, number, number] {
  const norm = Math.max(0, Math.min(1, (db - floorDb) / Math.max(10, -floorDb)));
  // Deep maroon obsidian -> rich wine maroon -> slate glass -> luminous glass blue -> ice white peaks
  if (norm < 0.28) {
    const t = norm / 0.28;
    return [Math.round(15 + t * 58), Math.round(7 + t * 9), Math.round(10 + t * 24)];
  }
  if (norm < 0.55) {
    const t = (norm - 0.28) / 0.27;
    return [Math.round(73 + t * 50), Math.round(16 + t * 26), Math.round(34 + t * 62)];
  }
  if (norm < 0.78) {
    const t = (norm - 0.55) / 0.23;
    return [Math.round(123 - t * 67), Math.round(42 + t * 140), Math.round(96 + t * 152)];
  }
  const t = (norm - 0.78) / 0.22;
  return [Math.round(56 + t * 184), Math.round(182 + t * 66), Math.round(248 + t * 7)];
}

export function SpectrogramCanvas({
  data,
  height = 360,
  currentTimeSec,
  selection,
  onSelect,
  onSeek,
  gainFloorDb = -84,
}: SpectrogramCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  // Render FFT magnitudes into cached offscreen bitmap when data or floor changes
  useEffect(() => {
    if (!data) {
      offscreenRef.current = null;
      return;
    }
    const maxFreq = data.sampleRate / 2;
    const logMin = Math.log10(MIN_FREQ_HZ);
    const logMax = Math.log10(Math.max(MIN_FREQ_HZ + 100, maxFreq));
    const outW = data.columns;
    const outH = 256;

    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const octx = off.getContext('2d');
    if (!octx) return;

    const img = octx.createImageData(outW, outH);
    const pixels = img.data;
    const hzPerBin = data.sampleRate / data.fftSize;

    for (let y = 0; y < outH; y++) {
      // Top of canvas = high freq, bottom = low freq (log scale)
      const yFrac = 1 - y / (outH - 1);
      const freq = Math.pow(10, logMin + yFrac * (logMax - logMin));
      const bin = Math.min(data.bins - 1, Math.max(0, Math.round(freq / hzPerBin)));

      for (let x = 0; x < outW; x++) {
        const db = data.magnitudesDb[x * data.bins + bin];
        const [r, g, b] = dbToStudioRgb(db, gainFloorDb);
        const idx = (y * outW + x) * 4;
        pixels[idx] = r;
        pixels[idx + 1] = g;
        pixels[idx + 2] = b;
        pixels[idx + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    offscreenRef.current = off;
  }, [data, gainFloorDb]);

  // Paint overlay (frequency grid, playhead, selection box)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const parent = canvas.parentElement;
    const width = Math.max(320, parent ? parent.clientWidth : 800);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0b0c0f';
    ctx.fillRect(0, 0, width, height);

    if (offscreenRef.current) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(offscreenRef.current, 0, 0, width, height);
    }

    const maxFreq = data.sampleRate / 2;
    const logMin = Math.log10(MIN_FREQ_HZ);
    const logMax = Math.log10(Math.max(MIN_FREQ_HZ + 100, maxFreq));
    const freqTicks = [50, 100, 250, 500, 1000, 2000, 5000, 10000, 16000].filter((f) => f < maxFreq);

    ctx.font = '11px "JetBrains Mono", monospace';
    for (const f of freqTicks) {
      const yFrac = (Math.log10(f) - logMin) / (logMax - logMin);
      const y = height - yFrac * height;
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(230,232,238,0.68)';
      ctx.fillText(formatHz(f), 8, Math.max(12, y - 4));
    }

    // Active spectral box selection
    const drawBox = (x1: number, y1: number, x2: number, y2: number, active: boolean) => {
      const bx = Math.min(x1, x2);
      const by = Math.min(y1, y2);
      const bw = Math.abs(x2 - x1);
      const bh = Math.abs(y2 - y1);
      ctx.fillStyle = active ? 'rgba(6, 182, 212, 0.22)' : 'rgba(59, 130, 246, 0.16)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = active ? '#22d3ee' : '#60a5fa';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, bw, bh);
    };

    if (dragStart && dragCurrent) {
      drawBox(dragStart.x, dragStart.y, dragCurrent.x, dragCurrent.y, true);
    } else if (selection && data.durationSec > 0) {
      const x1 = (selection.startSec / data.durationSec) * width;
      const x2 = (selection.endSec / data.durationSec) * width;
      const yLow = height - ((Math.log10(Math.max(MIN_FREQ_HZ, selection.lowHz)) - logMin) / (logMax - logMin)) * height;
      const yHigh = height - ((Math.log10(Math.max(MIN_FREQ_HZ, selection.highHz)) - logMin) / (logMax - logMin)) * height;
      drawBox(x1, yHigh, x2, yLow, false);
    }

    // Playhead
    if (data.durationSec > 0) {
      const px = Math.max(0, Math.min(width, (currentTimeSec / data.durationSec) * width));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
  }, [data, height, currentTimeSec, selection, dragStart, dragCurrent, gainFloorDb]);

  const pointToTimeFreq = (x: number, y: number, rect: DOMRect) => {
    if (!data) return { t: 0, hz: 1000 };
    const t = Math.max(0, Math.min(data.durationSec, (x / rect.width) * data.durationSec));
    const maxFreq = data.sampleRate / 2;
    const logMin = Math.log10(MIN_FREQ_HZ);
    const logMax = Math.log10(Math.max(MIN_FREQ_HZ + 100, maxFreq));
    const yFrac = Math.max(0, Math.min(1, 1 - y / rect.height));
    const hz = Math.round(Math.pow(10, logMin + yFrac * (logMax - logMin)));
    return { t, hz };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !data) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragStart || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    setDragCurrent({
      x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
    });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragStart || !canvasRef.current || !data) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const end = {
      x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
    };
    const dx = Math.abs(end.x - dragStart.x);
    const dy = Math.abs(end.y - dragStart.y);

    if (dx < 6 && dy < 6) {
      const { t } = pointToTimeFreq(end.x, end.y, rect);
      onSeek(t);
    } else {
      const a = pointToTimeFreq(dragStart.x, dragStart.y, rect);
      const b = pointToTimeFreq(end.x, end.y, rect);
      onSelect({
        startSec: Number(Math.min(a.t, b.t).toFixed(2)),
        endSec: Number(Math.max(a.t, b.t).toFixed(2)),
        lowHz: Math.min(a.hz, b.hz),
        highHz: Math.max(a.hz, b.hz),
      });
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-hairline bg-charcoal text-sm text-ink-secondary" style={{ height }}>
        Import an audio file to compute its real STFT spectrogram.
      </div>
    );
  }

  return (
    <div className="w-full overflow-hidden rounded-lg border border-hairline bg-obsidian">
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setDragStart(null);
          setDragCurrent(null);
        }}
        className="block w-full cursor-crosshair select-none"
        aria-label="Logarithmic frequency spectrogram"
      />
      <div className="flex items-center justify-between border-t border-hairline bg-charcoal px-3 py-1.5 font-mono text-[11px] text-ink-muted tabular-nums">
        <span>0:00</span>
        <span>
          STFT {data.fftSize}-pt Hann · {(data.sampleRate / 1000).toFixed(1)} kHz
        </span>
        <span>{formatShortTime(data.durationSec)}</span>
      </div>
    </div>
  );
}
