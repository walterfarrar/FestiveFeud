import { parseJoin } from './codes.js';
import { SHEET_URL } from './config.js';
import { currentRound, faceoffUp, roundPot, statusLine } from './game.js';
import { esc, html, raw } from './html.js';
import { loadShow } from './sheet.js';
import { sourceMessage } from './show.js';
import { pair } from './sync.js';

const app = document.querySelector('#app');
const ui = { filter: '', team: null, confirm: '' };

let show = null;
let game = null;
let channel = null;
let code = '';
let pinnedEpoch = '';
let epochLock = '';
let seqSeen = -1;
let newestSentAt = 0;
let relays = 0;
let lastStateAt = 0;
let tvHash = '';
let fetchedFor = '';
let paintKey = '';
let setupVisible = true;

function norm(value) {
  return String(value || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
}

function targetTeam() {
  const up = faceoffUp(game);
  if (up != null) return up;
  return ui.team;
}

function hotIndex() {
  if (!game) return null;
  if (game.phase === 'steal' && (game.control === 0 || game.control === 1)) return 1 - game.control;
  if (game.phase === 'play' || game.phase === 'pass') return game.control;
  if (game.phase === 'award') return game.award?.team ?? null;
  return null;
}

function send(action) {
  if (!channel || !epochLock) return;
  if (navigator.vibrate) navigator.vibrate(action.type === 'strike' ? 45 : 12);
  channel.publishCommand({
    epoch: epochLock,
    cmdId: crypto.randomUUID?.() || String(Date.now()),
    action,
  });
}

function consider(message) {
  if (!message || message.t !== 'state') return;
  if (pinnedEpoch && message.epoch !== pinnedEpoch) return;
  if (!pinnedEpoch && epochLock && message.epoch !== epochLock && message.sentAt < newestSentAt) return;
  if (message.epoch !== epochLock) seqSeen = -1;
  if (message.seq <= seqSeen) return;
  seqSeen = message.seq;
  newestSentAt = message.sentAt;
  epochLock = message.epoch;
  lastStateAt = Date.now();
  tvHash = message.hash;
  if (typeof message.setup === 'boolean') setupVisible = message.setup;
  const next = message.state;
  if (!game || next.phase !== game.phase || next.roundIndex !== game.roundIndex) {
    ui.filter = '';
    if (next.phase === 'faceoff') ui.team = null;
  }
  game = next;
  accept();
}

async function accept() {
  if (tvHash && tvHash !== show.hash && tvHash !== fetchedFor) {
    fetchedFor = tvHash;
    show = await loadShow();
  }
  const key = JSON.stringify(game) + tvHash + String(setupVisible);
  if (key === paintKey) {
    paintLink();
    return;
  }
  paintKey = key;
  ui.confirm = '';
  render();
}

function render() {
  const list = document.getElementById('list');
  const scroll = list ? list.scrollTop : 0;
  const filter = document.getElementById('filter');
  const caret = filter && document.activeElement === filter ? filter.selectionStart : null;
  app.innerHTML = view();
  const nextList = document.getElementById('list');
  if (nextList) nextList.scrollTop = scroll;
  const nextFilter = document.getElementById('filter');
  if (nextFilter && caret != null) {
    nextFilter.focus();
    nextFilter.setSelectionRange(caret, caret);
  }
}

function view() {
  if (!game) return waitingView();
  if (game.phase === 'lobby') return lobbyView();
  if (game.phase === 'done') return doneView();
  if (game.phase === 'faceoff-decide') return decideView();
  if (game.phase === 'pass') return passView();
  if (game.phase === 'award') return awardView();
  return playView();
}

function scoreRow() {
  const hot = hotIndex();
  return `<div class="mini">
    <div class="${hot === 0 ? 'hot' : ''}"><span>${esc(show.teams[0].name)}</span><b>${game.scores[0]}</b></div>
    <div class="${hot === 1 ? 'hot' : ''}"><span>${esc(show.teams[1].name)}</span><b>${game.scores[1]}</b></div>
  </div>`;
}

function mismatch() {
  if (!tvHash || tvHash === show.hash) return '';
  return '<p class="warn">This phone and the TV loaded different shows. Reload both.</p>';
}

function shell(body, dock = '') {
  const quit = ui.confirm === 'quit'
    ? `<div class="dock warn-dock">
        <p>Quit this game and go back to the lobby?</p>
        <div class="duo">
          <button type="button" data-act="quit-yes">Quit</button>
          <button type="button" data-act="quit-no">Keep playing</button>
        </div>
      </div>`
    : '<button type="button" class="texty" data-act="quit">Quit to lobby</button>';
  const tools = `${setupButton()}${quit}`;
  return `<div class="remote">
    <header class="bar">
      <span class="dot" id="link-dot"></span>
      <button type="button" class="brand-reset" data-act="leave">${esc(show.title)}</button>
      <button type="button" data-act="undo">Undo</button>
    </header>
    ${mismatch()}
    ${body}
    ${dock}
    ${tools}
  </div>`;
}

function waitingView() {
  const text = relays ? 'Looking for the TV…' : 'Reaching the pairing service…';
  return html`<div class="remote join">
    <p class="eyebrow">Host phone</p>
    <h1><button type="button" class="brand-reset" data-act="leave"><em>Festive</em> Feud</button></h1>
    <p class="code">${code}</p>
    <p>${text}</p>
    <p class="hint">Leave the board open on the TV. This phone runs the show, and it is the only screen that shows the answers.</p>
  </div>`;
}

function lobbyView() {
  const teams = show.teams.map((team) => html`<section>
    <h2>${team.name}</h2>
    <ol>${raw(team.players.map((name) => html`<li>${name}</li>`).join(''))}</ol>
  </section>`).join('');
  return html`<div class="remote join">
    <p class="eyebrow">Host phone</p>
    <h1><button type="button" class="brand-reset" data-act="leave">${esc(show.title)}</button></h1>
    <div class="rosters">${raw(teams)}</div>
    <p>${show.boardLabel} · ${show.rounds.length} rounds · ${show.strikes} misses</p>
    <p class="hint">${sourceMessage(show)}</p>
    <button type="button" class="go" data-act="start">Start the show</button>
    ${raw(setupButton())}
    <button type="button" class="texty" data-act="reload">Reload the sheet</button>
    <a class="texty" href="${SHEET_URL}" target="_blank" rel="noreferrer">Open the Google Sheet</a>
  </div>`;
}

function decideView() {
  return shell(`
    ${scoreRow()}
    <h2 class="prompt">${esc(statusLine(game, show))}</h2>
    <div class="duo big">
      <button type="button" data-act="winner" data-team="0">${esc(game.faceoffNames[0])}</button>
      <button type="button" data-act="winner" data-team="1">${esc(game.faceoffNames[1])}</button>
    </div>
  `);
}

function passView() {
  const name = show.teams[game.faceoffWinner].name;
  return shell(`
    ${scoreRow()}
    <h2 class="prompt">${esc(name)}, play or pass?</h2>
    <p class="hint">${esc(game.faceoffNames[game.faceoffWinner])} won the face-off. Play keeps control. Pass gives it to the other team.</p>
    <div class="duo big">
      <button type="button" class="play" data-act="play">Play</button>
      <button type="button" class="pass" data-act="pass">Pass</button>
    </div>
  `);
}

function awardView() {
  const last = game.roundIndex >= show.rounds.length - 1;
  const round = currentRound(game, show);
  const leftovers = game.award?.reason === 'hold' || game.award?.reason === 'steal';
  const hidden = leftovers
    ? round.answers.map((answer, index) => ({ answer, index })).filter(({ index }) => !game.revealed[index])
    : [];
  const list = hidden.length
    ? `<div class="list" id="list">${hidden.map(({ answer, index }) => `<button type="button" class="answer" data-act="reveal" data-rank="${index}">
        <span class="ap">${answer.points}</span>
        <span><b>${esc(answer.text)}</b></span>
      </button>`).join('')}</div>`
    : '';
  const hint = leftovers
    ? (hidden.length
      ? 'Tap each leftover answer. The TV flips it and plays the sound. Those points were not scored.'
      : 'The leftover answers are on the TV. They were not scored.')
    : 'Dim answers on the TV were still on the board. They were not scored.';
  return shell(`
    ${scoreRow()}
    <h2 class="prompt">${esc(statusLine(game, show))}</h2>
    <p class="hint">${hint}</p>
    ${list}
  `, `<div class="dock"><button type="button" class="go" data-act="next">${last ? 'See the winner' : 'Next round'}</button></div>`);
}

function doneView() {
  return `<div class="remote join">
    <p class="eyebrow">That's the show</p>
    <h1>${esc(statusLine(game, show))}</h1>
    ${scoreRow()}
    <button type="button" class="go" data-act="again">Play again</button>
    ${setupButton()}
    <button type="button" class="texty" data-act="restart">Back to the lobby</button>
  </div>`;
}

function setupButton() {
  const label = setupVisible ? 'Hide TV controls' : 'Show TV controls';
  return `<button type="button" class="texty setup-toggle" data-act="setup">${label}</button>`;
}

function said(team) {
  const pick = game.picks[team];
  if (!pick) {
    if (faceoffUp(game) === team) return 'Their answer';
    if (targetTeam() === team) return 'Tap what they said';
    return 'Rang the bell';
  }
  if (pick.rank == null) return 'Not on the board';
  return currentRound(game, show).answers[pick.rank].text;
}

function faceoffPrompt() {
  const up = faceoffUp(game);
  if (up != null) return statusLine(game, show);
  if (targetTeam() == null) return 'Who rang the bell first?';
  return `What did ${game.faceoffNames[targetTeam()]} say?`;
}

function faceoffHint() {
  if (faceoffUp(game) != null) return 'A board answer wins. Another miss, and you choose which family plays.';
  if (targetTeam() == null) return 'Tap whoever rang first. A board answer wins, and they choose play or pass.';
  return 'A board answer wins the face-off. The other person answers only after a miss.';
}

function playView() {
  const round = currentRound(game, show);
  const faceoff = game.phase === 'faceoff';
  const steal = game.phase === 'steal';
  const query = norm(ui.filter);
  const armed = targetTeam();
  const rows = round.answers
    .map((answer, index) => ({ answer, index }))
    .filter(({ answer }) => !query || norm([answer.text, ...answer.aliases].join(' ')).includes(query));
  const boardRows = Math.ceil(round.answers.length / 2);
  const columns = !query && round.answers.length > 5;
  const list = rows.map(({ answer, index }) => {
    const revealed = Boolean(game.revealed[index]);
    const act = faceoff ? 'pick' : (steal ? 'steal' : 'reveal');
    const alias = answer.aliases.length ? `<small>${esc(answer.aliases.join(', '))}</small>` : '';
    const waiting = faceoff && armed == null;
    return `<button type="button" class="answer${revealed ? ' done' : ''}" data-act="${act}" data-rank="${index}"${(revealed && !faceoff) || waiting ? ' disabled' : ''}>
      <span class="ap">${answer.points}</span>
      <span><b>${esc(answer.text)}</b>${alias}</span>
    </button>`;
  }).join('') || '<p class="hint">No answer matches that search.</p>';
  const players = faceoff ? `<div class="duo">${[0, 1].map((team) => `<button type="button" class="${armed === team ? 'armed' : ''}${game.picks[team]?.rank == null && game.picks[team] ? ' out' : ''}" data-act="arm" data-team="${team}">
      <b>${esc(game.faceoffNames[team])}</b>
      <small>${esc(said(team))}</small>
    </button>`).join('')}</div>` : '';
  const who = faceoff && armed != null ? game.faceoffNames[armed] : '';
  const miss = faceoff
    ? (who ? `<button type="button" class="miss" data-act="miss">Not on the board for ${esc(who)}</button>` : '')
    : (steal ? '<button type="button" class="miss" data-act="steal-miss">Not on the board</button>' : '');
  const already = '<button type="button" class="already" data-act="already">Already on the board</button>';
  const dock = game.phase === 'play'
    ? `<div class="dock"><button type="button" class="strike" data-act="strike">Strike</button>${already}</div>`
    : (game.phase === 'steal'
      ? `<div class="dock">${miss}${already}</div>`
      : (miss ? `<div class="dock">${miss}</div>` : ''));
  const pot = roundPot(game, show);
  const mult = round.multiplier > 1 ? ` · scores ×${round.multiplier}` : '';
  const prompt = faceoff ? faceoffPrompt() : statusLine(game, show);
  const note = faceoff ? faceoffHint() : `${pot} on the board${mult}`;
  return shell(`
    ${scoreRow()}
    <p class="prompt">${esc(prompt)}</p>
    <h2 class="question">${esc(round.question)}</h2>
    <p class="hint">${esc(note)}</p>
    ${players}
    <input id="filter" type="search" placeholder="Search the answers" enterkeyhint="search" autocomplete="off" value="${esc(ui.filter)}">
    <div class="list${columns ? ' columns' : ''}" id="list"${columns ? ` style="--rows:${boardRows}"` : ''}>${list}</div>
  `, dock);
}

function joinView(error = '') {
  return html`<form class="remote join">
    <p class="eyebrow">Host phone</p>
    <h1><button type="button" class="brand-reset" data-act="leave"><em>Festive</em> Feud</button></h1>
    <p>Enter the code on the TV.</p>
    <input name="code" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="48" placeholder="ABC 123" aria-label="Room code">
    <p class="warn">${error}</p>
    <button class="go" type="submit">Join the show</button>
  </form>`;
}

function paintLink() {
  const dot = document.getElementById('link-dot');
  if (!dot) return;
  const fresh = lastStateAt && Date.now() - lastStateAt < 15000;
  dot.classList.toggle('on', Boolean(fresh));
}

app.addEventListener('click', (event) => {
  const button = event.target.closest('[data-act]');
  if (!button || button.disabled) return;
  const act = button.dataset.act;
  if (act === 'arm') {
    const team = Number(button.dataset.team);
    if (game?.phase === 'faceoff' && game.picks[team]) return;
    ui.team = team;
    render();
    return;
  }
  if (act === 'leave') {
    window.location.replace(new URL('host.html', window.location.href).href);
    return;
  }
  if (act === 'quit') {
    ui.confirm = 'quit';
    render();
    return;
  }
  if (act === 'quit-no') {
    ui.confirm = '';
    render();
    return;
  }
  if (act === 'setup') {
    send({ type: 'setup', visible: !setupVisible });
    return;
  }
  if (act === 'quit-yes' || act === 'restart') {
    ui.confirm = '';
    send({ type: 'restart' });
    return;
  }
  if (act === 'pick' || act === 'miss') {
    const team = targetTeam();
    if (team !== 0 && team !== 1) return;
    send({ type: 'pick', team, rank: act === 'miss' ? null : Number(button.dataset.rank) });
    return;
  }
  const actions = {
    start: { type: 'start' },
    undo: { type: 'undo' },
    play: { type: 'pass', choice: 'play' },
    pass: { type: 'pass', choice: 'pass' },
    next: { type: 'next' },
    again: { type: 'again' },
    reload: { type: 'reload' },
    strike: { type: 'strike' },
    already: { type: 'already' },
    reveal: { type: 'reveal', rank: Number(button.dataset.rank) },
    steal: { type: 'steal', rank: Number(button.dataset.rank) },
    'steal-miss': { type: 'steal', rank: null },
    winner: { type: 'faceoffWinner', team: Number(button.dataset.team) },
  };
  if (actions[act]) send(actions[act]);
});

app.addEventListener('input', (event) => {
  if (event.target.id !== 'filter') return;
  ui.filter = event.target.value;
  render();
});

app.addEventListener('submit', (event) => {
  event.preventDefault();
  const parsed = parseJoin(new FormData(event.target).get('code'));
  if (parsed.code.length !== 6) {
    const error = event.target.querySelector('.warn');
    if (error) error.textContent = 'Enter all 6 characters. The code uses no I or O.';
    return;
  }
  window.location.hash = parsed.epoch ? `${parsed.code}~${parsed.epoch}` : parsed.code;
  window.location.reload();
});

document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    send({ type: 'undo' });
  }
});

async function stayAwake() {
  try {
    if (!navigator.wakeLock) return;
    await navigator.wakeLock.request('screen');
    document.addEventListener('visibilitychange', async () => {
      if (!document.hidden && navigator.wakeLock) await navigator.wakeLock.request('screen');
    });
  } catch {
    // The host can tap the screen if the phone dims.
  }
}

async function boot() {
  const parsed = parseJoin(window.location.hash);
  if (parsed.code.length !== 6) {
    app.innerHTML = joinView();
    return;
  }
  code = parsed.code;
  pinnedEpoch = parsed.epoch;
  epochLock = parsed.epoch;
  show = await loadShow();
  app.innerHTML = waitingView();
  channel = pair({
    code,
    role: 'host',
    onStatus(status) {
      relays = status.relays;
      if (!game) app.innerHTML = waitingView();
      else paintLink();
    },
    onState: consider,
  });
  const hello = () => channel.hello();
  hello();
  setTimeout(hello, 1200);
  setTimeout(hello, 3200);
  setInterval(hello, 8000);
  stayAwake();
  setInterval(() => {
    if (!game) return;
    paintLink();
    if (lastStateAt && Date.now() - lastStateAt > 15000) {
      const note = document.querySelector('.bar strong');
      if (note) note.dataset.quiet = '1';
    }
  }, 4000);
}

boot().catch((error) => {
  app.innerHTML = html`<div class="remote join"><h1>Festive Feud</h1><p>The host phone could not start.</p><p class="hint">${error instanceof Error ? error.message : 'Reload and try again.'}</p></div>`;
});
