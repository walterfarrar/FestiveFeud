const CLIPS = {
  open: new URL('../sfx/open.mp3', import.meta.url),
  faceoff: new URL('../sfx/faceoff.mp3', import.meta.url),
  reveal: new URL('../sfx/reveal.mp3', import.meta.url),
  strike: new URL('../sfx/strike.mp3', import.meta.url),
  steal: new URL('../sfx/steal.mp3', import.meta.url),
  award: new URL('../sfx/award.mp3', import.meta.url),
  win: new URL('../sfx/win.mp3', import.meta.url),
};

const players = {};
for (const [name, url] of Object.entries(CLIPS)) {
  const audio = new Audio(url.href);
  audio.preload = 'auto';
  audio.volume = 1;
  players[name] = audio;
}

let context;
try {
  localStorage.removeItem('ff-sound');
} catch {
  // Private mode can block storage. Sound still plays.
}

function getContext() {
  if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
  return context;
}

export function resume() {
  const audio = getContext();
  if (audio.state === 'suspended') return audio.resume();
  return Promise.resolve();
}

function tone({ freq, type = 'sine', at = 0, dur = 0.25, gain = 0.2, slide = 0 }) {
  const audio = getContext();
  const start = audio.currentTime + at;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), start + dur);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(amp);
  amp.connect(audio.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

function duh() {
  tone({ freq: 220, type: 'sawtooth', dur: 0.18, gain: 0.28 });
  tone({ freq: 146, type: 'sawtooth', at: 0.22, dur: 0.32, gain: 0.3 });
  tone({ freq: 110, type: 'square', dur: 0.18, gain: 0.12 });
  tone({ freq: 82, type: 'square', at: 0.22, dur: 0.32, gain: 0.14 });
}

function synth(name) {
  if (name === 'duh') {
    duh();
    return;
  }
  if (name === 'strike') {
    tone({ freq: 196, type: 'sawtooth', dur: 0.35, gain: 0.22, slide: 70 });
    return;
  }
  if (name === 'reveal' || name === 'open' || name === 'faceoff') {
    tone({ freq: 523, type: 'triangle', dur: 0.16, gain: 0.2 });
    tone({ freq: 784, type: 'triangle', at: 0.1, dur: 0.24, gain: 0.18 });
    return;
  }
  [392, 523, 659, 784].forEach((freq, index) => {
    tone({ freq, type: 'triangle', at: index * 0.1, dur: 0.32, gain: 0.18 });
  });
}

function sample(name) {
  const audio = players[name];
  if (!audio) return false;
  try {
    audio.pause();
    audio.currentTime = 0;
    const playing = audio.play();
    if (playing && playing.catch) playing.catch(() => synth(name));
    return true;
  } catch {
    return false;
  }
}

export function unlock() {
  resume();
  sample('open');
}

export function play(name) {
  const audio = getContext();
  const start = () => {
    if (name === 'duh') {
      duh();
      return;
    }
    if (!sample(name)) synth(name);
  };
  if (audio.state === 'suspended') audio.resume().then(start);
  else start();
}
