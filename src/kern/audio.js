// Synthetische Soundeffekte über die Web-Audio-API – keine Audiodateien nötig.

let ctx = null;
let haupt = null;
let rauschPuffer = null;
let lautstaerke = 0.6;

function start() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  haupt = ctx.createGain();
  haupt.gain.value = lautstaerke;
  const kompressor = ctx.createDynamicsCompressor();
  haupt.connect(kompressor).connect(ctx.destination);
  rauschPuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = rauschPuffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}

export function audioAktivieren() {
  if (start() && ctx.state === 'suspended') ctx.resume();
}

export function setzeLautstaerke(v) {
  lautstaerke = v;
  if (haupt) haupt.gain.value = v;
}

function huelle(dauer, spitze = 1, angriff = 0.005) {
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(spitze, t + angriff);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
  g.connect(haupt);
  return g;
}

function rauschen(dauer, filterTyp, frequenz, spitze, q = 1, freqEnde = null) {
  const quelle = ctx.createBufferSource();
  quelle.buffer = rauschPuffer;
  const f = ctx.createBiquadFilter();
  f.type = filterTyp;
  f.frequency.value = frequenz;
  f.Q.value = q;
  if (freqEnde) f.frequency.exponentialRampToValueAtTime(freqEnde, ctx.currentTime + dauer);
  quelle.connect(f).connect(huelle(dauer, spitze));
  quelle.start();
  quelle.stop(ctx.currentTime + dauer + 0.05);
}

function ton(typ, von, bis, dauer, spitze) {
  const o = ctx.createOscillator();
  o.type = typ;
  o.frequency.setValueAtTime(von, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(bis, ctx.currentTime + dauer);
  o.connect(huelle(dauer, spitze));
  o.start();
  o.stop(ctx.currentTime + dauer + 0.05);
}

const SOUNDS = {
  puls: () => {
    rauschen(0.12, 'bandpass', 2400, 0.5, 0.8, 600);
    ton('square', 420, 90, 0.09, 0.18);
  },
  plasma: () => {
    ton('sawtooth', 900, 60, 0.45, 0.3);
    rauschen(0.35, 'lowpass', 1800, 0.5, 1, 200);
  },
  leer: () => ton('square', 1800, 1500, 0.03, 0.12),
  nachladen: () => {
    rauschen(0.06, 'highpass', 3000, 0.3);
    setTimeout(() => ctx && rauschen(0.08, 'bandpass', 1500, 0.4, 3), 550);
    setTimeout(() => ctx && ton('square', 700, 1400, 0.06, 0.15), 900);
  },
  wechsel: () => {
    rauschen(0.1, 'bandpass', 900, 0.3, 2);
    setTimeout(() => ctx && ton('triangle', 500, 900, 0.08, 0.2), 350);
  },
  schild: () => {
    ton('sine', 120, 900, 0.6, 0.35);
    ton('triangle', 240, 1800, 0.5, 0.15);
  },
  treffer: () => rauschen(0.15, 'lowpass', 900, 0.6, 1, 100),
  einschlag: () => rauschen(0.08, 'bandpass', 3500, 0.25, 2),
  explosion: () => {
    rauschen(0.9, 'lowpass', 1200, 1, 0.7, 60);
    ton('sine', 110, 30, 0.7, 0.6);
  },
  schritt: () => rauschen(0.06, 'lowpass', 380, 0.18, 1),
  sprung: () => rauschen(0.12, 'lowpass', 600, 0.2, 1, 200),
  landung: () => rauschen(0.12, 'lowpass', 300, 0.4, 1),
  rolle: () => rauschen(0.35, 'bandpass', 500, 0.35, 0.7, 200),
  terminal: () => {
    for (let i = 0; i < 6; i++) setTimeout(() => ctx && ton('square', 1200 + Math.random() * 900, 1000, 0.04, 0.08), i * 140);
  },
  erfolg: () => {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => ctx && ton('triangle', f, f, 0.35, 0.25), i * 120));
  },
  niederlage: () => ton('sawtooth', 300, 40, 1.4, 0.3),
  tor: () => {
    rauschen(1.6, 'lowpass', 400, 0.5, 1, 120);
    ton('sine', 70, 50, 1.6, 0.3);
  },
  menue: () => ton('sine', 1400, 1100, 0.05, 0.06),
  warnung: () => ton('square', 880, 880, 0.12, 0.08),
  feindschuss: () => {
    ton('square', 700, 200, 0.08, 0.06);
    rauschen(0.06, 'bandpass', 1800, 0.12, 2);
  },
  donner: () => {
    rauschen(2.8, 'lowpass', 500, 0.9, 0.7, 40);
    setTimeout(() => ctx && rauschen(2.2, 'lowpass', 220, 0.7, 0.7, 40), 250);
  },
  generator: () => {
    ton('sawtooth', 40, 120, 1.6, 0.3);
    ton('sine', 80, 240, 1.6, 0.3);
  },
  aufnehmen: () => {
    ton('triangle', 600, 1200, 0.12, 0.2);
    setTimeout(() => ctx && ton('triangle', 900, 1800, 0.12, 0.2), 90);
  },
  boss_erwachen: () => {
    ton('sawtooth', 55, 90, 2.5, 0.45);
    ton('square', 110, 70, 2.2, 0.15);
    rauschen(2.5, 'lowpass', 300, 0.5, 1, 1200);
  },
  bohrer: () => {
    ton('sawtooth', 55, 48, 0.9, 0.16);
    ton('square', 110, 96, 0.9, 0.05);
    rauschen(0.9, 'bandpass', 900, 0.18, 1.5);
  },
  steinschlag: () => {
    ton('sine', 60, 28, 0.5, 0.5);
    rauschen(0.6, 'lowpass', 900, 0.6, 0.8, 120);
  },
  kran: () => {
    ton('sawtooth', 45, 70, 2.5, 0.12);
    rauschen(2.5, 'bandpass', 300, 0.1, 2);
  },
  motor: () => {
    ton('sawtooth', 35, 90, 1.4, 0.3);
    ton('square', 70, 160, 1.4, 0.08);
    rauschen(1.4, 'lowpass', 400, 0.3, 0.8, 900);
  },
  boss_schritt: () => {
    ton('sine', 70, 30, 0.4, 0.6);
    rauschen(0.25, 'lowpass', 250, 0.5);
  },
  boss_stampfen: () => {
    ton('sine', 90, 25, 0.9, 0.9);
    rauschen(1.0, 'lowpass', 600, 0.9, 0.7, 60);
  },
  boss_laden: () => {
    ton('sawtooth', 120, 900, 2.0, 0.18);
    ton('sine', 240, 1800, 2.0, 0.1);
  },
  boss_schuss: () => {
    ton('square', 400, 60, 0.18, 0.2);
    rauschen(0.15, 'lowpass', 1500, 0.35, 1, 300);
  },
  boss_tod: () => {
    ton('sawtooth', 200, 20, 3.5, 0.4);
    rauschen(3.5, 'lowpass', 900, 0.6, 0.7, 50);
  },
};

export function spiele(name) {
  if (!ctx || ctx.state !== 'running') return;
  SOUNDS[name]?.();
}

// Dauerhafte Umgebungsgeräusche (z. B. Regen)
let umgebung = null;
export function umgebungStarten(art) {
  if (!ctx) return;
  if (umgebung?.art === art) return;
  umgebungStoppen();
  const quelle = ctx.createBufferSource();
  quelle.buffer = rauschPuffer;
  quelle.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = { regen: 2600, wind: 700, hoehle: 180 }[art] || 400;
  f.Q.value = 0.4;
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  g.gain.exponentialRampToValueAtTime({ regen: 0.14, wind: 0.08, hoehle: 0.16 }[art] || 0.1, ctx.currentTime + 2);
  quelle.connect(f).connect(g).connect(haupt);
  quelle.start();
  umgebung = { art, quelle, g };
}

export function umgebungStoppen() {
  if (!umgebung || !ctx) return;
  const { quelle, g } = umgebung;
  g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
  quelle.stop(ctx.currentTime + 0.6);
  umgebung = null;
}
