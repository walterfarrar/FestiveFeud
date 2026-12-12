// The face-off is a ring-in. The host marks who hit the bell first.
// A board answer wins immediately, and that family chooses play or pass.
// The other player answers only after a miss. If both miss, the host
// chooses who gets control. Only a winning face-off answer is revealed.
// Points sit on the board as soon as an answer is revealed, but a team
// banks them only when the round ends: a sweep, a failed steal, or a
// successful steal. A successful steal gives the other team the whole pot,
// including the answer they just named.

export function currentRound(state, show) {
  return show.rounds[state.roundIndex] || null;
}

// The sheet's questions are dealt out in games of roundsPerGame. Each game keeps its own score.
export function perGame(show) {
  return Math.max(1, Math.floor(show.roundsPerGame || show.rounds.length));
}

export function gameCount(show) {
  return Math.max(1, Math.ceil(show.rounds.length / perGame(show)));
}

export function gameInfo(state, show) {
  const size = perGame(show);
  const first = state?.gameStart || 0;
  const last = Math.min(first + size, show.rounds.length) - 1;
  return {
    number: Math.floor(first / size) + 1,
    total: gameCount(show),
    first,
    last,
    rounds: last - first + 1,
    roundNumber: (state?.roundIndex ?? first) - first + 1,
    hasNext: last + 1 < show.rounds.length,
  };
}

export function gamesLabel(show) {
  const games = gameCount(show);
  const size = perGame(show);
  if (games === 1) return `${show.rounds.length} ${show.rounds.length === 1 ? 'round' : 'rounds'}`;
  return `${games} games of ${size} ${size === 1 ? 'round' : 'rounds'}`;
}

export function roundPot(state, show) {
  const round = currentRound(state, show);
  if (!round) return 0;
  return round.answers.reduce((sum, answer, index) => (
    sum + (state.revealed[index] ? answer.points : 0)
  ), 0);
}

export function playerName(show, team, index) {
  const players = show.teams[team].players;
  const safe = ((index % players.length) + players.length) % players.length;
  return players[safe];
}

export function createGame() {
  return {
    phase: 'lobby',
    gameStart: 0,
    roundIndex: 0,
    scores: [0, 0],
    nextPlayer: [0, 0],
    turn: [0, 0],
    faceoffNames: ['', ''],
    picks: [null, null],
    revealed: [],
    strikes: 0,
    control: null,
    faceoffWinner: null,
    decideReason: null,
    award: null,
    winner: null,
  };
}

function copy(state, patch) {
  return Object.assign({}, state, patch);
}

function allRevealed(state, show) {
  const round = currentRound(state, show);
  return Boolean(round)
    && state.revealed.length === round.answers.length
    && state.revealed.every(Boolean);
}

function winnerOf(scores) {
  if (scores[0] === scores[1]) return 'tie';
  return scores[0] > scores[1] ? 0 : 1;
}

function beginRound(state, show) {
  const round = show.rounds[state.roundIndex];
  if (!round) return state;
  // Each round opens on the matchup screen. The question appears when the host says go.
  return copy(state, {
    phase: 'matchup',
    revealed: round.answers.map(() => false),
    strikes: 0,
    picks: [null, null],
    control: null,
    faceoffWinner: null,
    decideReason: null,
    award: null,
    winner: null,
    faceoffNames: [
      playerName(show, 0, state.nextPlayer[0]),
      playerName(show, 1, state.nextPlayer[1]),
    ],
  });
}

function revealPick(state, team) {
  const pick = state.picks[team];
  if (!pick || pick.rank == null || state.revealed[pick.rank]) return state;
  const revealed = state.revealed.slice();
  revealed[pick.rank] = true;
  return copy(state, { revealed });
}

function give(state, show, team, reason) {
  const round = currentRound(state, show);
  const base = roundPot(state, show);
  const total = base * round.multiplier;
  const scores = state.scores.slice();
  scores[team] += total;
  return copy(state, {
    phase: 'award',
    scores,
    award: { team, base, multiplier: round.multiplier, total, reason },
  });
}

function finishFaceoff(state, show, team) {
  const revealedState = revealPick(state, team);
  const next = copy(revealedState, {
    phase: 'pass',
    faceoffWinner: team,
    control: team,
    decideReason: null,
  });
  if (allRevealed(next, show)) return give(next, show, team, 'sweep');
  return next;
}

export function faceoffUp(state) {
  if (!state || state.phase !== 'faceoff') return null;
  const answered = [0, 1].filter((team) => state.picks[team]);
  if (answered.length === 1 && state.picks[answered[0]].rank == null) return 1 - answered[0];
  return null;
}

function resolveFaceoff(state, show) {
  const round = currentRound(state, show);
  const picks = state.picks;
  const answered = [0, 1].filter((team) => picks[team]);
  if (answered.length === 1) {
    if (picks[answered[0]].rank == null) return state;
    return finishFaceoff(state, show, answered[0]);
  }
  if (answered.length < 2) return state;
  const ranks = [picks[0].rank, picks[1].rank];
  const hit = ranks.map((rank) => rank != null);
  if (!hit[0] && !hit[1]) {
    return copy(state, { phase: 'faceoff-decide', decideReason: 'miss' });
  }
  if (hit[0] !== hit[1]) return finishFaceoff(state, show, hit[0] ? 0 : 1);
  if (ranks[0] === ranks[1]) {
    return copy(state, { phase: 'faceoff-decide', decideReason: 'same' });
  }
  const points = ranks.map((rank) => round.answers[rank].points);
  if (points[0] === points[1]) {
    return copy(state, { phase: 'faceoff-decide', decideReason: 'tie' });
  }
  return finishFaceoff(state, show, points[0] > points[1] ? 0 : 1);
}

function validTeam(team) {
  return team === 0 || team === 1;
}

function pick(state, action, show) {
  if (state.phase !== 'faceoff') return state;
  if (!validTeam(action.team)) return state;
  const round = currentRound(state, show);
  let rank = action.rank;
  if (rank == null || rank === 'miss') rank = null;
  else {
    rank = Number(rank);
    if (!Number.isInteger(rank) || rank < 0 || rank >= round.answers.length) return state;
  }
  const picks = state.picks.slice();
  picks[action.team] = { rank };
  return resolveFaceoff(copy(state, { picks }), show);
}

function decide(state, action, show) {
  if (state.phase !== 'faceoff-decide') return state;
  if (!validTeam(action.team)) return state;
  return finishFaceoff(state, show, action.team);
}

function pass(state, action, show) {
  if (state.phase !== 'pass') return state;
  if (!validTeam(state.faceoffWinner)) return state;
  if (action.choice !== 'play' && action.choice !== 'pass') return state;
  const control = action.choice === 'play' ? state.faceoffWinner : 1 - state.faceoffWinner;
  // Both face-off players have had a turn, so each family starts with the person after them.
  const turn = [state.nextPlayer[0] + 1, state.nextPlayer[1] + 1];
  const next = copy(state, { phase: 'play', control, strikes: 0, turn });
  if (allRevealed(next, show)) return give(next, show, control, 'sweep');
  return next;
}

function reveal(state, action, show) {
  const leftovers = state.phase === 'award' && (state.award?.reason === 'hold' || state.award?.reason === 'steal');
  if (state.phase !== 'play' && !leftovers) return state;
  const round = currentRound(state, show);
  const rank = Number(action.rank);
  if (!Number.isInteger(rank) || rank < 0 || rank >= round.answers.length) return state;
  if (state.revealed[rank]) return state;
  const revealed = state.revealed.slice();
  revealed[rank] = true;
  if (leftovers) return copy(state, { revealed });
  const next = copy(state, { revealed, turn: passTurn(state) });
  if (allRevealed(next, show)) return give(next, show, state.control, 'sweep');
  return next;
}

function strike(state, show) {
  if (state.phase !== 'play') return state;
  if (!validTeam(state.control)) return state;
  const strikes = state.strikes + 1;
  if (strikes >= show.strikes) return copy(state, { strikes, phase: 'steal' });
  return copy(state, { strikes, turn: passTurn(state) });
}

function turnsOf(state) {
  return state.turn || [state.nextPlayer[0] + 1, state.nextPlayer[1] + 1];
}

function passTurn(state) {
  const turn = turnsOf(state).slice();
  turn[state.control] += 1;
  return turn;
}

// Who is answering right now, by team. Both face-off players show only during the face-off.
export function onStage(state, show) {
  const names = [null, null];
  if (!state) return names;
  if (state.phase === 'matchup' || state.phase === 'faceoff' || state.phase === 'faceoff-decide') {
    return [state.faceoffNames[0] || null, state.faceoffNames[1] || null];
  }
  if (state.phase === 'pass' && validTeam(state.faceoffWinner)) {
    names[state.faceoffWinner] = state.faceoffNames[state.faceoffWinner];
    return names;
  }
  if (!validTeam(state.control)) return names;
  const team = state.phase === 'play' ? state.control : (state.phase === 'steal' ? 1 - state.control : null);
  if (team == null) return names;
  names[team] = playerName(show, team, turnsOf(state)[team]);
  return names;
}

function steal(state, action, show) {
  if (state.phase !== 'steal') return state;
  if (!validTeam(state.control)) return state;
  const round = currentRound(state, show);
  const thief = 1 - state.control;
  if (action.rank == null || action.rank === 'miss') return give(state, show, state.control, 'hold');
  const rank = Number(action.rank);
  if (!Number.isInteger(rank) || rank < 0 || rank >= round.answers.length) return state;
  if (state.revealed[rank]) return state;
  const revealed = state.revealed.slice();
  revealed[rank] = true;
  return give(copy(state, { revealed }), show, thief, 'steal');
}

function nextRound(state, show) {
  if (state.phase !== 'award') return state;
  const upcoming = state.roundIndex + 1;
  if (upcoming > gameInfo(state, show).last) {
    return copy(state, { phase: 'done', winner: winnerOf(state.scores) });
  }
  return beginRound(copy(state, {
    roundIndex: upcoming,
    nextPlayer: [state.nextPlayer[0] + 1, state.nextPlayer[1] + 1],
  }), show);
}

export function reduce(state, action, show) {
  if (!action || typeof action.type !== 'string') return state;
  switch (action.type) {
    case 'start':
      if (state.phase !== 'lobby') return state;
      return beginRound(copy(state, {
        gameStart: 0,
        roundIndex: 0,
        scores: [0, 0],
        nextPlayer: [0, 0],
        winner: null,
      }), show);
    case 'go':
      if (state.phase !== 'matchup') return state;
      return copy(state, { phase: 'faceoff' });
    case 'pick':
      return pick(state, action, show);
    case 'faceoffWinner':
      return decide(state, action, show);
    case 'pass':
      return pass(state, action, show);
    case 'reveal':
      return reveal(state, action, show);
    case 'strike':
      return strike(state, show);
    case 'steal':
      return steal(state, action, show);
    case 'next':
      return nextRound(state, show);
    case 'again': {
      // The next game picks up with the next questions. After the last game, start again from the first.
      if (state.phase !== 'done') return state;
      const info = gameInfo(state, show);
      const gameStart = info.hasNext ? info.last + 1 : 0;
      return beginRound(copy(createGame(), {
        gameStart,
        roundIndex: gameStart,
        nextPlayer: [state.nextPlayer[0] + 1, state.nextPlayer[1] + 1],
      }), show);
    }
    case 'restart':
      return createGame();
    default:
      return state;
  }
}

export function createTable(show, initial, past) {
  let state = initial || createGame();
  const history = Array.isArray(past) ? past.slice(-20) : [];
  return {
    get state() {
      return state;
    },
    get history() {
      return history.slice();
    },
    dispatch(action) {
      if (!action) return state;
      if (action.type === 'undo') {
        if (!history.length) return state;
        state = history.pop();
        return state;
      }
      const next = reduce(state, action, show);
      if (next === state) return state;
      history.push(state);
      if (history.length > 20) history.shift();
      state = next;
      return state;
    },
  };
}

export function multiplierLabel(multiplier) {
  if (multiplier === 1) return 'Single points';
  if (multiplier === 2) return 'Double points';
  if (multiplier === 3) return 'Triple points';
  return `×${multiplier} points`;
}

export function awardWord(reason) {
  if (reason === 'sweep') return 'Sweep';
  if (reason === 'steal') return 'Steal';
  return 'No steal';
}

export function statusLine(state, show) {
  if (!state || state.phase === 'lobby') return 'Ready when you are';
  if (state.phase === 'done') {
    if (state.winner === 'tie') return "It's a tie";
    return `${show.teams[state.winner].name} take the win`;
  }
  const team = (index) => show.teams[index].name;
  const [left, right] = state.faceoffNames;
  switch (state.phase) {
    case 'matchup':
      return `${left} vs ${right}`;
    case 'faceoff': {
      const up = faceoffUp(state);
      if (up != null) return `${state.faceoffNames[1 - up]} missed. ${state.faceoffNames[up]}, you're up.`;
      return `Ring in!  ${left}  vs  ${right}`;
    }
    case 'faceoff-decide':
      if (state.decideReason === 'same') return 'They said the same thing. Who was first?';
      if (state.decideReason === 'miss') return 'Neither answer is on the board. Who plays?';
      return 'That face-off is a tie.';
    case 'pass':
      return `${team(state.faceoffWinner)}, play or pass?`;
    case 'play': {
      const leftMisses = show.strikes - state.strikes;
      const who = onStage(state, show)[state.control];
      if (state.strikes === 0) return `${who}'s turn for ${team(state.control)}`;
      if (leftMisses === 1) return `${who}'s turn · one miss left`;
      return `${who}'s turn · ${leftMisses} misses left`;
    }
    case 'steal':
      return `${team(1 - state.control)}, one chance to steal`;
    case 'award': {
      const award = state.award;
      const math = award.multiplier > 1 ? ` · ${award.base} × ${award.multiplier}` : '';
      return `${awardWord(award.reason)} · ${team(award.team)} +${award.total}${math}`;
    }
    default:
      return '';
  }
}
