import { useEffect, useRef } from 'react';
import { TimelineMarker } from '../types/studio';

interface WaveformCanvasProps {
  peaks: number[];
  durationSec: number;
  currentTimeSec: number;
  color: string;
  height?: number;
  zoom?: number;
  loopEnabled?: boolean;
  loopStartSec?: number;
  loopEndSec?: number;
  markers?: TimelineMarker[];
  onSeek?: (timeSec: number) => void;
  muted?: boolean;
}

export function WaveformCanvas({
  peaks,
  durationSec,
  currentTimeSec,
  color,
  height = 68,
  zoom = 1,
  loopEnabled = false,
  loopStartSec = 0,
  loopEndSec = 0,
  markers = [],
  onSeek,
  muted = false,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const baseWidth = Math.max(200, container.clientWidth);
    const width = Math.max(baseWidth, Math.round(baseWidth * zoom));

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const midY = height / 2;

    // Fine vertical grid lines
    if (durationSec > 0) {
      const targetStepSec = durationSec > 180 ? 15 : durationSec > 60 ? 5 : 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      for (let t = targetStepSec; t < durationSec; t += targetStepSec) {
        const x = (t / durationSec) * width;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
    }

    // Center zero-crossing reference line
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // Loop shaded region (frosted glass blue)
    if (loopEnabled && durationSec > 0 && loopEndSec > loopStartSec) {
      const lx = (loopStartSec / durationSec) * width;
      const lw = ((loopEndSec - loopStartSec) / durationSec) * width;
      ctx.fillStyle = 'rgba(56,189,248,0.14)';
      ctx.fillRect(lx, 0, lw, height);
      ctx.strokeStyle = 'rgba(125,211,252,0.6)';
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, height);
      ctx.moveTo(lx + lw, 0);
      ctx.lineTo(lx + lw, height);
      ctx.stroke();
    }

    // Draw real peak bars
    if (peaks.length > 0) {
      const barStep = width / peaks.length;
      const amp = height * 0.42;
      ctx.fillStyle = muted ? 'rgba(147,118,131,0.32)' : color;
      ctx.globalAlpha = muted ? 0.45 : 0.9;

      if (barStep >= 1.5) {
        const barW = Math.max(1, barStep - 0.6);
        for (let i = 0; i < peaks.length; i++) {
          const p = Math.max(0.015, peaks[i]);
          const h = p * amp * 2;
          ctx.fillRect(i * barStep, midY - h / 2, barW, h);
        }
      } else {
        // Dense envelope fill for ultra-long zoomed-out tracks
        ctx.beginPath();
        for (let x = 0; x < width; x++) {
          const startIdx = Math.floor((x / width) * peaks.length);
          const endIdx = Math.min(peaks.length, Math.max(startIdx + 1, Math.floor(((x + 1) / width) * peaks.length)));
          let maxP = 0;
          for (let i = startIdx; i < endIdx; i++) {
            if (peaks[i] > maxP) maxP = peaks[i];
          }
          const y = midY - Math.max(0.015, maxP) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let x = width - 1; x >= 0; x--) {
          const startIdx = Math.floor((x / width) * peaks.length);
          const endIdx = Math.min(peaks.length, Math.max(startIdx + 1, Math.floor(((x + 1) / width) * peaks.length)));
          let maxP = 0;
          for (let i = startIdx; i < endIdx; i++) {
            if (peaks[i] > maxP) maxP = peaks[i];
          }
          const y = midY + Math.max(0.015, maxP) * amp;
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Section / user markers
    if (durationSec > 0 && markers.length > 0) {
      for (const m of markers) {
        const mx = (m.timeSec / durationSec) * width;
        ctx.strokeStyle = m.color || 'rgba(125,211,252,0.55)';
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(mx, 0);
        ctx.lineTo(mx, height);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Playhead cursor (crisp ice glass blue)
    if (durationSec > 0) {
      const px = Math.min(width, Math.max(0, (currentTimeSec / durationSec) * width));
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
  }, [peaks, durationSec, currentTimeSec, color, height, zoom, loopEnabled, loopStartSec, loopEndSec, markers, muted]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSeek || durationSec <= 0 || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * durationSec);
  };

  return (
    <div ref={containerRef} className="relative w-full overflow-x-auto overflow-y-hidden select-none">
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        className={onSeek ? 'block cursor-crosshair' : 'block'}
        aria-label="Audio waveform display"
      />
    </div>
  );
}
