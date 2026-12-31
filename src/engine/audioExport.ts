import { AudioTrackRecord, DrumEvent } from '../types/studio';

export type WavBitDepth = 16 | 24 | 32;

export function dbToGain(db: number): number {
  if (db <= -60) return 0;
  return Math.pow(10, db / 20);
}

/**
 * Encodes an AudioBuffer into a true standards-compliant WAV Blob
 * supporting 16-bit PCM, 24-bit PCM, or 32-bit IEEE Float.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer, bitDepth: WavBitDepth = 24): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const audioFormat = bitDepth === 32 ? 3 : 1; // 3 = IEEE Float, 1 = PCM

  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, audioFormat, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      let sample = channels[c][i];
      if (!Number.isFinite(sample)) sample = 0;
      sample = Math.max(-1, Math.min(1, sample));

      if (bitDepth === 16) {
        const s16 = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
        view.setInt16(offset, s16, true);
        offset += 2;
      } else if (bitDepth === 24) {
        const s24 = sample < 0 ? Math.round(sample * 0x800000) : Math.round(sample * 0x7fffff);
        view.setUint8(offset, s24 & 0xff);
        view.setUint8(offset + 1, (s24 >> 8) & 0xff);
        view.setUint8(offset + 2, (s24 >> 16) & 0xff);
        offset += 3;
      } else {
        view.setFloat32(offset, sample, true);
        offset += 4;
      }
    }
  }

  return new Blob([ab], { type: 'audio/wav' });
}

/**
 * Renders one or more tracks with their real mixer EQ, compressor, gain, pan, and phase invert
 * via OfflineAudioContext at the chosen sample rate.
 */
export async function renderTracksToBuffer(
  tracks: AudioTrackRecord[],
  buffers: Map<string, AudioBuffer>,
  sampleRate: number,
  includeMasterProcessing = true
): Promise<AudioBuffer> {
  let maxDuration = 0;
  for (const t of tracks) {
    const b = buffers.get(t.id);
    if (b && b.duration > maxDuration) maxDuration = b.duration;
  }
  if (maxDuration <= 0) {
    throw new Error('No audio buffers available for rendering.');
  }

  const length = Math.ceil(maxDuration * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);

  const masterGain = offline.createGain();
  masterGain.gain.value = 1;

  if (includeMasterProcessing) {
    const limiter = offline.createDynamicsCompressor();
    limiter.threshold.value = -0.8;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
    masterGain.connect(limiter);
    limiter.connect(offline.destination);
  } else {
    masterGain.connect(offline.destination);
  }

  for (const track of tracks) {
    const buf = buffers.get(track.id);
    if (!buf) continue;
    const src = offline.createBufferSource();
    src.buffer = buf;

    const gain = offline.createGain();
    const polarity = track.phaseInvert ? -1 : 1;
    gain.gain.value = dbToGain(track.volumeDb) * dbToGain(track.clipGainDb) * polarity;

    const low = offline.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 120;
    low.gain.value = track.eq.enabled ? track.eq.lowGainDb : 0;

    const mid = offline.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = track.eq.midFreqHz || 1000;
    mid.Q.value = 1.2;
    mid.gain.value = track.eq.enabled ? track.eq.midGainDb : 0;

    const high = offline.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 8000;
    high.gain.value = track.eq.enabled ? track.eq.highGainDb : 0;

    const comp = offline.createDynamicsCompressor();
    if (track.compressor.enabled) {
      comp.threshold.value = track.compressor.thresholdDb;
      comp.ratio.value = track.compressor.ratio;
      comp.attack.value = track.compressor.attackMs / 1000;
      comp.release.value = track.compressor.releaseMs / 1000;
    } else {
      comp.threshold.value = 0;
      comp.ratio.value = 1;
    }

    const panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, track.pan));

    src.connect(gain);
    gain.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(comp);
    comp.connect(panner);
    panner.connect(masterGain);

    src.start(0);
  }

  return offline.startRendering();
}

function writeVarLen(value: number): number[] {
  const bytes: number[] = [];
  let buffer = value & 0x7f;
  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

/**
 * Generates a real Standard MIDI File (.mid, Format 0, Channel 10 General MIDI drums)
 * from detected onset/transient events. Clearly labeled as detected transient MIDI.
 */
export function encodeDrumEventsToMidi(events: DrumEvent[], bpm: number): Blob {
  const ppq = 480;
  const safeBpm = Math.max(40, Math.min(240, Math.round(bpm)));
  const microsPerBeat = Math.round(60_000_000 / safeBpm);

  const noteMap: Record<DrumEvent['band'], number> = {
    kick: 36,
    snare: 38,
    hihat: 42,
    cymbal: 49,
    percussion: 39,
  };

  interface MidiMsg {
    tick: number;
    bytes: number[];
  }
  const msgs: MidiMsg[] = [
    {
      tick: 0,
      bytes: [
        0xff,
        0x51,
        0x03,
        (microsPerBeat >> 16) & 0xff,
        (microsPerBeat >> 8) & 0xff,
        microsPerBeat & 0xff,
      ],
    },
  ];

  for (const evt of events) {
    const startTick = Math.max(0, Math.round((evt.timeSec * safeBpm * ppq) / 60));
    const endTick = startTick + Math.round(ppq * 0.12);
    const note = noteMap[evt.band] ?? 36;
    const velocity = Math.max(24, Math.min(127, Math.round(evt.strength * 127)));
    msgs.push({ tick: startTick, bytes: [0x99, note, velocity] });
    msgs.push({ tick: endTick, bytes: [0x89, note, 0] });
  }

  msgs.sort((a, b) => a.tick - b.tick);

  const trackData: number[] = [];
  let prevTick = 0;
  for (const m of msgs) {
    const delta = Math.max(0, m.tick - prevTick);
    prevTick = m.tick;
    trackData.push(...writeVarLen(delta), ...m.bytes);
  }
  // End of track
  trackData.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // header length
    0x00, 0x00,             // format 0
    0x00, 0x01,             // 1 track
    (ppq >> 8) & 0xff, ppq & 0xff,
  ];
  const trkLen = trackData.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (trkLen >> 24) & 0xff,
    (trkLen >> 16) & 0xff,
    (trkLen >> 8) & 0xff,
    trkLen & 0xff,
  ];

  return new Blob([new Uint8Array([...header, ...trackHeader, ...trackData])], {
    type: 'audio/midi',
  });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
