import QRCode from 'qrcode';
import { play, unlock } from './audio.js';
import { formatCode, makeCode } from './codes.js';
import { SESSION_HOURS, SESSION_KEY, SHEET_URL } from './config.js';
import {
  awardWord,
  createTable,
  currentRound,
  faceoffUp,
  multiplierLabel,
  roundPot,
  statusLine,
} from './game.js';
import { h } from './html.js';
import { loadShow } from './sheet.js';
import { sourceMessage } from './show.js';
import { pair } from './sync.js';

const app = document.querySelector('#app');
let show;
let table;
let channel;
let code = '';
let epoch = '';
let seq = 0;
let relays = 0;
let hostSeen = 0;
let setupVisible = true;
let viewKey = '';
let prior = null;

function readSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!saved || Date.now() - saved.savedAt > SESSION_HOURS * 60 * 60 * 1000) return null;
    return saved;
  } catch {
    return null;
  }
}

function saveSession() {
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    savedAt: Date.now(),
    code,
    epoch,
    seq,
    hash: show.hash,
    state: table.state,
    history: table.history,
    setup: setupVisible,
  }));
}

function hostUrl() {
  return new URL(`host.html#${code}~${epoch}`, window.location.href).href;
}

function push() {
  seq += 1;
  channel?.publishState({
    epoch,
    seq,
    sentAt: Date.now(),
    hash: show.hash,
    state: table.state,
    setup: setupVisible,
  });
  saveSession();
}

function dispatch(action) {
  if (action?.type === 'reload') {
    if (table.state.phase === 'lobby' || table.state.phase === 'done') reloadShow();
    return;
  }
  if (action?.type === 'setup') {
    const visible = action.visible !== false;
    if (visible === setupVisible) return;
    setupVisible = visible;
    paintLink();
    push();
    return;
  }
  if (action?.type === 'already') {
    play('duh');
    flashAlready();
    return;
  }
  const before = table.state;
  table.dispatch(action);
  if (table.state === before) return;
  render();
  push();
}

function skeletonKey() {
  const state = table.state;
  if (state.phase === 'lobby') return `lobby-${show.hash}-${code}`;
  if (state.phase === 'done') return `done-${show.hash}`;
  const round = currentRound(state, show);
  return `board-${show.hash}-${state.roundIndex}-${round.answers.length}`;
}

function render() {
  const key = skeletonKey();
  if (key !== viewKey) {
    viewKey = key;
    app.replaceChildren(skeleton());
    if (document.getElementById('qr')) drawQr();
  }
  if (table.state.phase === 'lobby') paintLobby();
  else if (table.state.phase === 'done') paintDone();
  else paintBoard();
  effects(table.state);
  paintLink();
  placeChip();
}

let soundArmed = false;

function placeChip() {
  const chip = document.getElementById('sound-chip');
  if (chip) chip.hidden = soundArmed;
}

function skeleton() {
  if (table.state.phase === 'lobby') return lobbySkeleton();
  if (table.state.phase === 'done') return doneSkeleton();
  return boardSkeleton();
}

function lobbySkeleton() {
  const counts = show.rounds.map((round) => round.answers.length);
  const same = counts.every((count) => count === counts[0]);
  const board = same ? `Top ${counts[0]}` : show.boardLabel;
  return h('section', { class: 'lobby' },
    h('header', { class: 'hero' },
      h('p', { class: 'eyebrow' }, show.tagline || 'A Christmas survey show'),
      h('h1', {}, h('button', { type: 'button', class: 'brand-reset', 'data-act': 'reset' }, h('em', {}, 'Festive'), ' Feud')),
      h('p', { class: 'chips' }, `${board}  ·  ${show.rounds.length} rounds  ·  ${show.strikes} misses`),
    ),
    h('div', { class: 'lobby-main' },
      h('div', { class: 'rosters' },
        roster(0),
        roster(1),
      ),
      h('aside', { class: 'pair backstage' },
        h('div', { id: 'qr', class: 'qr' }),
        h('div', {},
          h('p', { class: 'pair-kicker' }, 'On the host phone, scan or open'),
          h('p', { class: 'host-url', id: 'host-url' }),
          h('p', { class: 'code', id: 'room-code' }, formatCode(code)),
          h('p', { class: 'link-status', id: 'link-status' }, 'Reaching the pairing service…'),
        ),
      ),
    ),
    h('div', { class: 'actions backstage' },
      h('button', { type: 'button', class: 'gold', 'data-act': 'fullscreen' }, 'Fill the TV'),
      h('button', { type: 'button', class: 'gold', 'data-act': 'host' }, 'Open the host on this computer'),
      h('button', { type: 'button', class: 'cream', 'data-act': 'reload' }, 'Reload the sheet'),
      h('button', { type: 'button', class: 'ghost', 'data-act': 'new-code' }, 'New room code'),
    ),
    h('footer', { class: 'lobby-foot backstage' },
      h('p', { id: 'source-line' }, sourceMessage(show)),
      show.source.playersFromSheet ? null : h('p', { class: 'hint' }, 'Dasher, Buddy, and the rest are sample names. Change them on the Players tab.'),
      h('details', {},
        h('summary', {}, 'Change names, rounds, and how many answers show'),
        h('div', { class: 'help' },
          h('p', {}, 'The Google Sheet is the control panel. Reload this TV after you edit it.'),
          h('p', {}, 'answer_count is how many top answers are on the board, from 1 to 10. rounds_to_play is how many questions you play. Add or remove rows on Players to change who is playing, and set their team to 1 or 2.'),
          h('p', {}, 'Rank 1 is the top answer. A round can set its own answer_count, or leave that cell blank to use the setting.'),
          h('p', {}, h('a', { href: SHEET_URL, target: '_blank', rel: 'noreferrer' }, 'Open the Google Sheet')),
          show.warnings.length ? h('ul', {}, ...show.warnings.slice(0, 5).map((warning) => h('li', {}, warning))) : null,
        ),
      ),
    ),
  );
}

function roster(index) {
  const team = show.teams[index];
  return h('article', { class: `roster team-${index}`, style: `--players:${Math.max(team.players.length, 1)}` },
    h('h2', {}, team.name),
    h('ol', {}, ...team.players.map((name) => h('li', {}, name))),
  );
}

function boardSkeleton() {
  const round = currentRound(table.state, show);
  const single = round.answers.length <= 5;
  const rows = single ? round.answers.length : Math.ceil(round.answers.length / 2);
  return h('section', { class: 'stage' },
    h('header', { class: 'scoreboard' },
      teamCard(0),
      h('div', { class: 'brand-block' },
        h('p', { class: 'round', id: 'round' }),
        h('button', { type: 'button', class: 'wordmark brand-reset', 'data-act': 'reset' }, h('em', {}, 'Festive'), ' Feud'),
        h('p', { class: 'mult', id: 'mult' }),
      ),
      teamCard(1),
    ),
    h('h2', { class: 'question', id: 'question' }),
    h('p', { class: 'status', id: 'status' }),
    h('div', { class: 'frame', id: 'frame' },
      h('div', {
        class: `answers${single ? ' single' : ''}${rows >= 5 ? ' dense' : ''}`,
        style: `--rows:${rows}`,
      }, ...round.answers.map((_, index) => h('article', { class: 'plaque', 'data-i': index },
        h('span', { class: 'num' }, index + 1),
        h('span', { class: 'label' }),
        h('span', { class: 'pts' }),
      ))),
    ),
    h('footer', { class: 'foot' },
      h('div', { class: 'pot' },
        h('span', { id: 'pot-label' }, 'On the board'),
        h('strong', { id: 'pot' }, '0'),
      ),
      h('div', { class: 'marks', id: 'marks' },
        ...Array.from({ length: show.strikes }, (_, index) => h('i', { class: 'mark', 'data-i': index })),
      ),
      h('div', { class: 'foot-tools backstage' },
        h('i', { id: 'link-dot', class: 'dot' }),
        h('button', { type: 'button', class: 'ghost', 'data-act': 'host' }, 'Host'),
      ),
    ),
  );
}

function teamCard(index) {
  return h('div', { class: `team team-${index}`, id: `team-${index}` },
    h('p', { class: 'team-name' }, show.teams[index].name),
    h('p', { class: 'score', id: `score-${index}` }, '0'),
    h('p', { class: 'face', id: `face-${index}` }),
  );
}

function doneSkeleton() {
  return h('section', { class: 'finale' },
    h('p', { class: 'eyebrow' }, 'The survey is closed'),
    h('h2', { id: 'winner' }, 'Merry Christmas'),
    h('div', { class: 'final-scores' },
      h('div', {},
        h('span', { class: 'team-name' }, show.teams[0].name),
        h('strong', { id: 'final-0' }, '0'),
      ),
      h('div', {},
        h('span', { class: 'team-name' }, show.teams[1].name),
        h('strong', { id: 'final-1' }, '0'),
      ),
    ),
    h('p', { class: 'status', id: 'done-note' }, 'The host phone can start a rematch.'),
    h('div', { class: 'actions backstage' },
      h('button', { type: 'button', class: 'gold', 'data-act': 'host' }, 'Open the host on this computer'),
    ),
  );
}

function paintLobby() {
  const url = new URL('host.html', window.location.href);
  const hostLine = document.getElementById('host-url');
  if (hostLine) hostLine.textContent = `${url.host}${url.pathname}`;
}

function paintDone() {
  const state = table.state;
  document.getElementById('winner').textContent = statusLine(state, show);
  tweenScore(document.getElementById('final-0'), state.scores[0]);
  tweenScore(document.getElementById('final-1'), state.scores[1]);
}

function paintBoard() {
  const state = table.state;
  const round = currentRound(state, show);
  document.getElementById('round').textContent = `Round ${state.roundIndex + 1} of ${show.rounds.length}`;
  document.getElementById('mult').textContent = multiplierLabel(round.multiplier);
  document.getElementById('question').textContent = round.question;
  const status = document.getElementById('status');
  status.textContent = statusLine(state, show);
  status.classList.toggle('award', state.phase === 'award');
  const hot = hotTeam(state);
  [0, 1].forEach((index) => {
    const card = document.getElementById(`team-${index}`);
    card.classList.toggle('hot', hot === index);
    card.classList.toggle('duel', state.phase === 'faceoff' || state.phase === 'faceoff-decide');
    card.classList.toggle('ahead', state.scores[index] > state.scores[1 - index]);
    tweenScore(document.getElementById(`score-${index}`), state.scores[index]);
    document.getElementById(`face-${index}`).textContent = state.faceoffNames[index] || '';
  });
  document.querySelectorAll('.plaque').forEach((plaque) => {
    const index = Number(plaque.dataset.i);
    const answer = round.answers[index];
    const revealed = Boolean(state.revealed[index]);
    const was = plaque.dataset.on === '1';
    plaque.dataset.on = revealed ? '1' : '0';
    plaque.classList.toggle('shown', revealed);
    plaque.classList.remove('missed');
    const label = plaque.querySelector('.label');
    const points = plaque.querySelector('.pts');
    if (revealed) {
      label.textContent = answer.text;
      points.textContent = String(answer.points);
      if (!was) {
        plaque.classList.remove('pop');
        void plaque.offsetWidth;
        plaque.classList.add('pop');
      }
    } else {
      label.textContent = '';
      points.textContent = '';
      plaque.classList.remove('pop');
    }
  });
  document.querySelectorAll('.mark').forEach((mark) => {
    mark.classList.toggle('on', Number(mark.dataset.i) < state.strikes);
  });
  const potLabel = document.getElementById('pot-label');
  const pot = document.getElementById('pot');
  if (state.phase === 'award') {
    potLabel.textContent = 'Scored';
    pot.textContent = String(state.award.base);
  } else {
    potLabel.textContent = 'On the board';
    pot.textContent = String(roundPot(state, show));
  }
}

function hotTeam(state) {
  const up = faceoffUp(state);
  if (up != null) return up;
  if (state.phase === 'play' || state.phase === 'pass') return state.control;
  if (state.phase === 'steal' && (state.control === 0 || state.control === 1)) return 1 - state.control;
  if (state.phase === 'award' && state.award) return state.award.team;
  return null;
}

function tweenScore(el, to) {
  if (!el) return;
  const from = Number(el.dataset.n ?? el.textContent ?? 0);
  if (from === to && el.textContent === String(to)) return;
  const token = Number(el.dataset.tween || 0) + 1;
  el.dataset.tween = String(token);
  el.dataset.n = String(to);
  const start = performance.now();
  const step = (now) => {
    if (Number(el.dataset.tween) !== token) return;
    const t = Math.min(1, (now - start) / 700);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = String(Math.round(from + (to - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function effects(state) {
  const previous = prior;
  prior = state;
  if (!previous) return;
  const before = (previous.revealed || []).filter(Boolean).length;
  const after = (state.revealed || []).filter(Boolean).length;
  if (after > before) play('reveal');
  const faceoffMisses = missPicks(state) - missPicks(previous);
  if (faceoffMisses > 0) {
    play('strike');
    flashStrike(1);
  } else if (state.strikes > previous.strikes) {
    play('strike');
    flashStrike(state.strikes);
  }
  if (state.phase === 'award' && previous.phase !== 'award') {
    if (previous.phase === 'steal' && state.award?.reason === 'hold') {
      play('strike');
      flashStrike(1);
    } else {
      play(state.award?.reason === 'steal' ? 'steal' : 'award');
    }
  }
  if (state.phase === 'done' && previous.phase !== 'done') play('win');
  if (state.phase === 'faceoff' && previous.phase !== 'faceoff') play('faceoff');
}

function missPicks(state) {
  return (state?.picks || []).filter((pick) => pick && pick.rank == null).length;
}

const STRIKE_X = '<svg viewBox="0 0 100 100" aria-hidden="true"><path fill="#ff4040" d="M18 14h18l14 18 14-18h18L54 42l22 28H58L50 58 42 70H22L44 42 18 14z"/></svg>';

function flashAlready() {
  const banner = document.getElementById('already');
  if (!banner) return;
  banner.hidden = false;
  banner.classList.remove('go');
  void banner.offsetWidth;
  banner.classList.add('go');
  clearTimeout(banner.hideTimer);
  banner.hideTimer = setTimeout(() => {
    banner.hidden = true;
    banner.classList.remove('go');
  }, 1600);
}

function flashStrike(count) {
  const frame = document.getElementById('frame');
  const slam = document.getElementById('slam');
  const row = document.getElementById('slam-row');
  if (frame) {
    frame.classList.remove('shake');
    void frame.offsetWidth;
    frame.classList.add('shake');
  }
  if (!slam || !row) return;
  row.replaceChildren();
  for (let i = 0; i < count; i += 1) {
    const mark = document.createElement('span');
    mark.className = 'big-x';
    mark.innerHTML = STRIKE_X;
    row.append(mark);
  }
  slam.setAttribute('aria-label', count === 1 ? '1 strike' : `${count} strikes`);
  slam.hidden = false;
  slam.classList.remove('go');
  void slam.offsetWidth;
  slam.classList.add('go');
  clearTimeout(slam.hideTimer);
  slam.hideTimer = setTimeout(() => {
    slam.hidden = true;
    slam.classList.remove('go');
  }, 2400);
}

function paintLink() {
  const el = document.getElementById('link-status');
  const dot = document.getElementById('link-dot');
  const quiet = hostSeen && Date.now() - hostSeen > 18000;
  let text = 'Scan the code with the host phone';
  if (!hostSeen && relays === 0) text = 'Reaching the pairing service…';
  else if (!hostSeen) text = 'Scan the code with the host phone';
  else if (quiet) text = 'The host phone went quiet. You can open the host on this computer.';
  else text = 'Host phone is in';
  if (el) el.textContent = text;
  if (dot) dot.classList.toggle('on', Boolean(hostSeen) && !quiet);
  document.body.classList.toggle('setup-hidden', !setupVisible);
  placeChip();
}

async function drawQr() {
  const holder = document.getElementById('qr');
  if (!holder) return;
  try {
    holder.innerHTML = await QRCode.toString(hostUrl(), {
      type: 'svg',
      margin: 1,
      color: { dark: '#1c140f', light: '#fff6e4' },
    });
  } catch {
    holder.textContent = formatCode(code);
  }
}

function openHost() {
  window.open(hostUrl(), 'festive-feud-host', 'popup,width=440,height=900');
}

async function reloadShow() {
  show = await loadShow();
  table = createTable(show);
  prior = null;
  viewKey = '';
  seq = 0;
  render();
  push();
}

let allowLeave = false;

function resetRoom() {
  allowLeave = true;
  localStorage.removeItem(SESSION_KEY);
  window.location.reload();
}

function resetToHost() {
  allowLeave = true;
  localStorage.removeItem(SESSION_KEY);
  window.location.replace(new URL('host.html', window.location.href).href);
}

function toggleFull() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
}

function decorate() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  const snow = document.getElementById('snow');
  for (let i = 0; i < 26; i += 1) {
    const flake = document.createElement('i');
    flake.style.left = `${Math.random() * 100}%`;
    flake.style.animationDuration = `${9 + Math.random() * 10}s`;
    flake.style.animationDelay = `${-Math.random() * 14}s`;
    flake.style.opacity = String(0.25 + Math.random() * 0.45);
    flake.style.fontSize = `${8 + Math.random() * 10}px`;
    flake.textContent = '❄';
    snow.append(flake);
  }
  const lights = document.getElementById('lights');
  const colors = ['#ff5d6c', '#ffd15c', '#7dffa8', '#8ecbff', '#ff9ad5'];
  for (let i = 0; i < 28; i += 1) {
    const bulb = document.createElement('i');
    bulb.style.background = colors[i % colors.length];
    bulb.style.color = colors[i % colors.length];
    bulb.style.animationDelay = `${i * 0.12}s`;
    lights.append(bulb);
  }
}

async function stayAwake() {
  try {
    if (!navigator.wakeLock) return;
    await navigator.wakeLock.request('screen');
    document.addEventListener('visibilitychange', async () => {
      if (!document.hidden) await navigator.wakeLock.request('screen');
    });
  } catch {
    // The laptop can stay awake on its own power settings.
  }
}

async function boot() {
  decorate();
  const saved = readSession();
  if (saved?.code && saved?.epoch) {
    code = saved.code;
    epoch = saved.epoch;
    seq = saved.seq || 0;
    setupVisible = saved.setup !== false;
  } else {
    code = makeCode(6);
    epoch = makeCode(4);
  }
  show = await loadShow();
  if (saved?.state && saved.hash === show.hash) table = createTable(show, saved.state, saved.history);
  else {
    table = createTable(show);
    seq = 0;
  }
  channel = pair({
    code,
    role: 'board',
    onStatus(status) {
      relays = status.relays;
      paintLink();
    },
    onHello() {
      hostSeen = Date.now();
      push();
      paintLink();
    },
    onCommand(message) {
      if (message.epoch !== epoch) return;
      hostSeen = Date.now();
      dispatch(message.action);
      paintLink();
    },
  });
  render();
  push();
  stayAwake();
  setInterval(paintLink, 2000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) push();
  });
}

document.addEventListener('pointerdown', () => {
  if (soundArmed) return;
  soundArmed = true;
  unlock();
  placeChip();
});

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const act = button.dataset.act;
  if (act === 'fullscreen') toggleFull();
  if (act === 'host') openHost();
  if (act === 'reload') reloadShow();
  if (act === 'new-code') resetRoom();
  if (act === 'reset') resetToHost();
});

window.addEventListener('beforeunload', (event) => {
  if (allowLeave || !table) return;
  const phase = table.state.phase;
  if (phase === 'lobby' || phase === 'done') return;
  event.preventDefault();
  event.returnValue = '';
});

boot().catch((error) => {
  app.replaceChildren(h('section', { class: 'lobby' },
    h('h1', {}, 'Festive Feud'),
    h('p', {}, 'The board could not start. Reload the page.'),
    h('p', { class: 'hint' }, error instanceof Error ? error.message : 'Unknown error'),
  ));
});
