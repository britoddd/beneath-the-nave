// Placeholder sounds made in code. Real recordings replace these in milestone 4.
import type { Camera, Vector3 } from 'three';
import { Vector3 as V3 } from 'three';
import { touching } from './touch.ts';

let ctx: AudioContext | undefined;
let out: GainNode;
let noiseBuffer: AudioBuffer;

export function startAudio(): void {
  if (ctx) return void ctx.resume();
  ctx = new AudioContext();
  out = ctx.createGain();
  out.gain.value = 0.6;
  out.connect(ctx.destination);
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

const p = new V3(), dir = new V3();
export function placeListener(camera: Camera): void {
  if (!ctx) return;
  const l = ctx.listener;
  camera.getWorldPosition(p);
  camera.getWorldDirection(dir);
  if (l.positionX) {
    l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
    l.forwardX.value = dir.x; l.forwardY.value = dir.y; l.forwardZ.value = dir.z;
  } else { // Firefox
    l.setPosition(p.x, p.y, p.z);
    l.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0);
  }
}

function envelope(gain: number, length: number, at?: Vector3): GainNode {
  const g = ctx!.createGain();
  const t = ctx!.currentTime;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  if (at) {
    const pan = new PannerNode(ctx!, { panningModel: touching() ? 'equalpower' : 'HRTF', distanceModel: 'inverse', refDistance: 2, positionX: at.x, positionY: at.y, positionZ: at.z });
    g.connect(pan).connect(out);
  } else g.connect(out);
  return g;
}

function noise(gain: number, length: number, type: BiquadFilterType, from: number, to: number, at?: Vector3): void {
  if (!ctx) return;
  const src = new AudioBufferSourceNode(ctx, { buffer: noiseBuffer, loop: true });
  const f = new BiquadFilterNode(ctx, { type, frequency: from, Q: 0.8 });
  f.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + length);
  src.connect(f).connect(envelope(gain, length, at));
  src.start(0, Math.random());
  src.stop(ctx.currentTime + length);
}

function tone(gain: number, length: number, type: OscillatorType, from: number, to: number, at?: Vector3): void {
  if (!ctx) return;
  const o = new OscillatorNode(ctx, { type, frequency: from });
  o.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + length);
  o.connect(envelope(gain, length, at));
  o.start();
  o.stop(ctx.currentTime + length);
}

export const sound = {
  swing: (at?: Vector3) => noise(0.35, 0.22, 'bandpass', 500, 1500, at),
  chop: (at: Vector3) => { noise(0.9, 0.16, 'lowpass', 1400, 200, at); tone(0.7, 0.14, 'sine', 130, 50, at); },
  sever: (at: Vector3) => { noise(1, 0.45, 'bandpass', 2400, 260, at); tone(0.9, 0.3, 'triangle', 95, 34, at); },
  thud: (at?: Vector3) => tone(0.7, 0.18, 'sine', 90, 38, at),
  block: () => { noise(0.5, 0.12, 'bandpass', 900, 400); tone(0.4, 0.1, 'square', 190, 90); },
  helmet: (at: Vector3) => { tone(0.7, 0.55, 'triangle', 1450, 1320, at); tone(0.45, 0.4, 'sine', 2680, 2500, at); noise(0.7, 0.07, 'highpass', 2600, 2600, at); },
  parry: () => { tone(0.35, 0.7, 'triangle', 2100, 1900); tone(0.25, 0.5, 'sine', 3170, 3000); noise(0.4, 0.06, 'highpass', 3000, 3000); },
  boom: () => { noise(2, 0.75, 'lowpass', 3800, 90); tone(1.4, 0.35, 'sine', 120, 28); },
  rifle: (at: Vector3) => { noise(2.2, 0.6, 'lowpass', 6000, 220, at); tone(1.4, 0.2, 'sine', 180, 45, at); },
  takeAim: (at: Vector3) => { noise(0.5, 0.08, 'bandpass', 2600, 1800, at); tone(0.3, 0.9, 'triangle', 420, 760, at); },
  stab: (at: Vector3) => { noise(0.7, 0.12, 'bandpass', 1800, 500, at); tone(0.3, 0.1, 'sine', 160, 70, at); },
  call: (at: Vector3) => { tone(0.6, 0.35, 'sawtooth', 210, 290, at); tone(0.4, 0.5, 'square', 140, 180, at); },
  screech: (at: Vector3) => { tone(0.55, 0.55, 'sawtooth', 620, 1350, at); noise(0.5, 0.5, 'bandpass', 1500, 3200, at); },
  slam: (at: Vector3) => { noise(1.6, 0.6, 'lowpass', 900, 60, at); tone(1.2, 0.5, 'sine', 80, 26, at); },
  snuff: (at?: Vector3) => { noise(0.5, 0.35, 'lowpass', 1100, 160, at); tone(0.3, 0.3, 'sine', 110, 50, at); },
  kindle: (at?: Vector3) => { noise(0.7, 0.55, 'bandpass', 240, 1300, at); tone(0.35, 0.35, 'sine', 70, 120, at); },
  flare: () => { noise(1, 0.7, 'bandpass', 260, 1500); tone(0.6, 0.6, 'sine', 55, 95); },
  door: () => { noise(0.6, 1.1, 'lowpass', 500, 120); tone(0.3, 0.9, 'sawtooth', 70, 48); },
  latch: () => { noise(0.3, 0.06, 'bandpass', 1400, 900); tone(0.2, 0.08, 'square', 220, 160); },
  take: () => { noise(0.25, 0.09, 'bandpass', 1600, 2200); tone(0.12, 0.12, 'triangle', 420, 560); },
  page: () => noise(0.3, 0.22, 'highpass', 1800, 4200),
  /** The thing below, answering. Two slow beats. */
  pulse: (strength: number) => { tone(0.9 + strength, 1.1, 'sine', 48, 26); setTimeout(() => tone(0.6 + strength * 0.8, 1.4, 'sine', 40, 22), 520); },
  rumble: (gain: number) => noise(gain, 2.6, 'lowpass', 130, 60),
  crack: (at: Vector3) => { noise(0.9, 0.35, 'bandpass', 1300, 260, at); tone(0.5, 0.25, 'sine', 100, 40, at); },
  bandage: () => noise(0.25, 0.3, 'bandpass', 1900, 1200),
  healed: () => tone(0.2, 0.3, 'sine', 260, 330),
  shot: () => { noise(1.6, 0.5, 'lowpass', 5200, 180); tone(1.1, 0.22, 'sine', 160, 36); },
  dry: () => noise(0.25, 0.04, 'highpass', 2500, 2500),
  round: () => { noise(0.22, 0.05, 'bandpass', 3000, 2000); tone(0.08, 0.06, 'square', 900, 600); },
  ready: () => { noise(0.16, 0.12, 'bandpass', 700, 1500); tone(0.12, 0.16, 'triangle', 330, 300); },
  step: (at?: Vector3) => noise(at ? 0.3 : 0.12, 0.09, 'lowpass', 420, 130, at),
  hurt: () => { tone(0.5, 0.25, 'sawtooth', 150, 80); noise(0.6, 0.14, 'lowpass', 900, 150); },
  warn: (at: Vector3) => tone(0.35, 0.4, 'sawtooth', 105, 185, at),
  pain: (at: Vector3) => tone(0.4, 0.28, 'sawtooth', 240, 120, at),
  death: (at: Vector3) => tone(0.45, 0.9, 'sawtooth', 190, 48, at),
  heart: () => { tone(0.5, 0.13, 'sine', 62, 40); },
};
