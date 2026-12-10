const CLIPS = {
  open: new URL('../sfx/open.mp3', import.meta.url),
  faceoff: new URL('../sfx/faceoff.mp3', import.meta.url),
  reveal: new URL('../sfx/reveal.mp3', import.meta.url),
  strike: new URL('../sfx/strike.mp3', import.meta.url),
  steal: new URL('../sfx/steal.mp3', import.meta.url),
  award: new URL('../sfx/award.mp3', import.meta.url),
  win: new URL('../sfx/win.mp3', import.meta.url),
};

const GAIN = {
  open: 0.55,
  faceoff: 0.7,
  reveal: 0.75,
  strike: 0.9,
  steal: 0.8,
  award: 0.75,
  win: 0.85,
};

let context;
let enabled = localStorage.getItem('ff-sound') !== 'off';
let resumed = false;
let ready;
const buffers = {};

export function soundEnabled() {
  return enabled;
}

export function setSoundEnabled(on) {
  enabled = Boolean(on);
  localStorage.setItem('ff-sound', enabled ? 'on' : 'off');
  if (enabled) resume();
}

function getContext() {
  if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
  return context;
}

function load() {
  if (ready) return ready;
  const audio = getContext();
  ready = Promise.all(Object.entries(CLIPS).map(async ([name, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(name);
    const encoded = await response.arrayBuffer();
    buffers[name] = await audio.decodeAudioData(encoded.slice(0));
  })).catch(() => {});
  return ready;
}

export function resume() {
  resumed = true;
  const audio = getContext();
  const unlocking = audio.state === 'suspended' ? audio.resume() : Promise.resolve();
  return Promise.all([unlocking, load()]);
}

function tone({ freq, type = 'sine', at = 0, dur = 0.25, gain = 0.12, slide = 0 }) {
  const audio = getContext();
  const start = audio.currentTime + at;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), start + dur);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.02);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(amp);
  amp.connect(audio.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

function synth(name) {
  if (name === 'reveal' || name === 'open') {
    tone({ freq: 523.25, type: 'triangle', dur: 0.18, gain: 0.14 });
    tone({ freq: 783.99, type: 'triangle', at: 0.1, dur: 0.28, gain: 0.12 });
  } else if (name === 'strike') {
    tone({ freq: 196, type: 'sawtooth', dur: 0.35, gain: 0.12, slide: 70 });
    tone({ freq: 90, type: 'square', dur: 0.28, gain: 0.08 });
  } else if (name === 'faceoff') {
    tone({ freq: 440, type: 'triangle', dur: 0.16, gain: 0.12 });
    tone({ freq: 659, type: 'triangle', at: 0.14, dur: 0.24, gain: 0.12 });
  } else if (name === 'steal' || name === 'award' || name === 'win') {
    [392, 523, 659, 784].forEach((freq, index) => {
      tone({ freq, type: 'triangle', at: index * 0.1, dur: 0.36, gain: 0.12 });
    });
  }
}

function sample(name) {
  const buffer = buffers[name];
  if (!buffer) return false;
  const audio = getContext();
  const source = audio.createBufferSource();
  const amp = audio.createGain();
  source.buffer = buffer;
  amp.gain.value = GAIN[name] ?? 0.75;
  source.connect(amp);
  amp.connect(audio.destination);
  source.start();
  return true;
}

export function play(name) {
  if (!enabled || !resumed || !CLIPS[name]) return;
  const start = () => {
    if (!sample(name)) synth(name);
  };
  if (buffers[name]) start();
  else load().then(start);
}
