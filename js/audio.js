let context;
let enabled = localStorage.getItem('ff-sound') !== 'off';
let resumed = false;

export function soundEnabled() {
  return enabled;
}

export function setSoundEnabled(on) {
  enabled = Boolean(on);
  localStorage.setItem('ff-sound', enabled ? 'on' : 'off');
  if (enabled) resume();
}

export function resume() {
  resumed = true;
  const audio = getContext();
  if (audio.state === 'suspended') return audio.resume();
  return Promise.resolve();
}

function getContext() {
  if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
  return context;
}

function tone({ freq, type = 'sine', at = 0, dur = 0.25, gain = 0.06, slide = 0 }) {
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

export function play(name) {
  if (!enabled || !resumed) return;
  if (name === 'reveal') {
    tone({ freq: 523.25, type: 'triangle', dur: 0.18, gain: 0.07 });
    tone({ freq: 659.25, type: 'triangle', at: 0.08, dur: 0.22, gain: 0.07 });
    tone({ freq: 783.99, type: 'triangle', at: 0.16, dur: 0.3, gain: 0.06 });
  } else if (name === 'strike') {
    tone({ freq: 196, type: 'sawtooth', dur: 0.28, gain: 0.045, slide: 80 });
    tone({ freq: 90, type: 'square', dur: 0.2, gain: 0.03 });
  } else if (name === 'steal') {
    [523, 659, 784, 1046].forEach((freq, index) => {
      tone({ freq, type: 'triangle', at: index * 0.09, dur: 0.32, gain: 0.07 });
    });
  } else if (name === 'award') {
    [392, 523, 659, 784].forEach((freq, index) => {
      tone({ freq, type: 'triangle', at: index * 0.1, dur: 0.36, gain: 0.06 });
    });
  } else if (name === 'win') {
    [523, 659, 784, 1046, 784, 1046].forEach((freq, index) => {
      tone({ freq, type: 'triangle', at: index * 0.12, dur: 0.4, gain: 0.07 });
    });
  } else if (name === 'open') {
    tone({ freq: 659, type: 'sine', dur: 0.18, gain: 0.04 });
    tone({ freq: 988, type: 'sine', at: 0.12, dur: 0.28, gain: 0.045 });
  } else if (name === 'faceoff') {
    tone({ freq: 440, type: 'triangle', dur: 0.14, gain: 0.05 });
    tone({ freq: 554, type: 'triangle', at: 0.16, dur: 0.22, gain: 0.05 });
  }
}
