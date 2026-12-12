import { BANK } from './defaults.js';

const SETTING_KEYS = {
  game_title: 'title',
  title: 'title',
  tagline: 'tagline',
  subtitle: 'tagline',
  team_1_name: 'team1',
  team1: 'team1',
  team_1: 'team1',
  team_one: 'team1',
  left_team: 'team1',
  team_2_name: 'team2',
  team2: 'team2',
  team_2: 'team2',
  team_two: 'team2',
  right_team: 'team2',
  answer_count: 'answerCount',
  answers: 'answerCount',
  top_answers: 'answerCount',
  number_of_answers: 'answerCount',
  number_of_top_answers: 'answerCount',
  num_answers: 'answerCount',
  num_top_answers: 'answerCount',
  top_answer_count: 'answerCount',
  board_size: 'answerCount',
  strikes: 'strikes',
  strike_count: 'strikes',
  misses: 'strikes',
  rounds_to_play: 'roundsToPlay',
  rounds: 'roundsToPlay',
  number_of_rounds: 'roundsToPlay',
  num_rounds: 'roundsToPlay',
  rounds_per_game: 'roundsPerGame',
  rounds_in_a_game: 'roundsPerGame',
  game_length: 'roundsPerGame',
};

const PLAYER_KEYS = new Set([
  'players',
  'number_of_players',
  'player_count',
  'num_players',
  'team_size',
]);

const IGNORED_KEYS = new Set(['setting', 'key', 'value', 'val', 'what_it_does', 'notes', 'note', 'help', 'description']);

export function keyOf(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function num(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value == null) return null;
  const cleaned = String(value).trim().replace(/[, ]/g, '').replace(/pts?$/i, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function splitAliases(value) {
  const seen = new Set();
  const aliases = [];
  for (const part of String(value || '').split(/[,|]/)) {
    const alias = part.trim().replace(/\s+/g, ' ');
    const key = alias.toLowerCase();
    if (!alias || seen.has(key)) continue;
    seen.add(key);
    aliases.push(alias);
  }
  return aliases;
}

function clampInt(value, min, max) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function defaultMultiplier(index) {
  if (index < 3) return 1;
  if (index < 6) return 2;
  return 3;
}

export function showHash(show) {
  const payload = JSON.stringify({
    title: show.title,
    strikes: show.strikes,
    roundsPerGame: show.roundsPerGame,
    teams: show.teams,
    rounds: show.rounds,
  });
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function freshBank() {
  return {
    title: BANK.title,
    tagline: BANK.tagline,
    teamNames: BANK.teamNames.slice(),
    players: BANK.players.map((team) => team.slice()),
    answerCount: BANK.answerCount,
    strikes: BANK.strikes,
    roundsToPlay: BANK.roundsToPlay,
    roundsPerGame: BANK.roundsPerGame,
    roundsExplicit: false,
    rounds: BANK.rounds.map((round) => ({
      question: round.question,
      multiplier: round.multiplier,
      answerCount: null,
      answers: round.answers.map(([text, points, aliases], index) => ({
        text,
        points,
        aliases: splitAliases(aliases),
        rank: index + 1,
        order: index,
      })),
    })),
  };
}

function rowsOf(grid) {
  const headers = (grid[0] || []).map(keyOf);
  const records = [];
  for (let r = 1; r < grid.length; r += 1) {
    const record = {};
    let any = false;
    headers.forEach((header, index) => {
      const value = grid[r][index] ?? '';
      if (String(value).trim() !== '') any = true;
      if (header) record[header] = value;
    });
    if (any) records.push(record);
  }
  return { headers, records };
}

function isSettingsGrid(grid) {
  if (!grid || !grid.length) return false;
  const headers = grid[0].map(keyOf);
  if (headers.includes('setting') || headers.includes('key')) return true;
  if (headers.includes('name') && headers.includes('value')) return true;
  return grid.some((row) => SETTING_KEYS[keyOf(row[0])]);
}

function isPlayersGrid(grid) {
  if (!grid || grid.length < 2) return false;
  const headers = grid[0].map(keyOf);
  return headers.includes('team') && (headers.includes('name') || headers.includes('player'));
}

function isRoundsGrid(grid) {
  if (!grid || grid.length < 2) return false;
  const headers = grid[0].map(keyOf);
  return headers.includes('question') || headers.includes('prompt') || headers.includes('survey');
}

function isAnswersGrid(grid) {
  if (!grid || grid.length < 2) return false;
  const headers = grid[0].map(keyOf);
  return headers.includes('answer') || headers.includes('response');
}

function applyKey(bank, rawKey, rawVal, warnings) {
  const key = keyOf(rawKey);
  if (!key || IGNORED_KEYS.has(key)) return;
  const field = SETTING_KEYS[key];
  if (!field) {
    if (PLAYER_KEYS.has(key)) {
      warnings.push('To change the number of players, add or remove rows on the Players tab.');
    } else if (warnings.filter((warning) => warning.startsWith('Unknown setting')).length < 3) {
      warnings.push(`Unknown setting "${String(rawKey).trim()}".`);
    }
    return;
  }

  const text = String(rawVal ?? '').trim().replace(/\s+/g, ' ');
  if (field === 'title') {
    if (text) bank.title = text.slice(0, 40);
    return;
  }
  if (field === 'tagline') {
    bank.tagline = text.slice(0, 80);
    return;
  }
  if (field === 'team1' || field === 'team2') {
    if (!text) return;
    bank.teamNames[field === 'team1' ? 0 : 1] = text.slice(0, 24);
    return;
  }
  if (field === 'answerCount') {
    const value = num(rawVal);
    if (value == null) {
      warnings.push('answer_count should be a number from 1 to 10.');
      return;
    }
    if (value < 1 || value > 10) warnings.push(`answer_count ${value} was kept between 1 and 10.`);
    bank.answerCount = clampInt(value, 1, 10);
    return;
  }
  if (field === 'strikes') {
    const value = num(rawVal);
    if (value == null) {
      warnings.push('strikes should be a number from 1 to 5.');
      return;
    }
    if (value < 1 || value > 5) warnings.push(`strikes ${value} was kept between 1 and 5.`);
    bank.strikes = clampInt(value, 1, 5);
    return;
  }
  if (field === 'roundsPerGame') {
    const value = num(rawVal);
    if (!text) return;
    if (value == null || value < 1) {
      warnings.push('rounds_per_game should be a number, like 3.');
      return;
    }
    bank.roundsPerGame = Math.floor(value);
    return;
  }
  const token = text.toLowerCase();
  if (!token || token === 'all') {
    bank.roundsToPlay = null;
    bank.roundsExplicit = true;
    return;
  }
  const rounds = num(rawVal);
  if (rounds == null || rounds < 1) {
    warnings.push('rounds_to_play should be a number, or blank for every question.');
    return;
  }
  bank.roundsToPlay = Math.floor(rounds);
  bank.roundsExplicit = true;
}

function applySettings(bank, grid, warnings) {
  const { headers, records } = rowsOf(grid);
  const tabular = headers.includes('setting') || headers.includes('key') || (headers.includes('name') && headers.includes('value'));
  if (tabular) {
    for (const record of records) {
      applyKey(bank, record.setting ?? record.key ?? record.name ?? '', record.value ?? record.val ?? '', warnings);
    }
    return;
  }
  for (const row of grid) applyKey(bank, row[0], row[1], warnings);
}

function teamIndex(value, teamNames) {
  const key = keyOf(value);
  if (!key) return null;
  if (['1', 'team_1', 'team1', 'one', 'left', 'a'].includes(key) || key.startsWith('1_') || key.startsWith('team_1')) return 0;
  if (['2', 'team_2', 'team2', 'two', 'right', 'b'].includes(key) || key.startsWith('2_') || key.startsWith('team_2')) return 1;
  if (key === keyOf(teamNames[0])) return 0;
  if (key === keyOf(teamNames[1])) return 1;
  return null;
}

function parsePlayers(grid, teamNames, warnings) {
  const { records } = rowsOf(grid);
  if (!records.length) return null;
  const teams = [[], []];
  records.forEach((record, index) => {
    const name = String(record.name || record.player || record.player_name || '').trim().replace(/\s+/g, ' ');
    if (!name) return;
    const team = teamIndex(record.team ?? record.side ?? record.family, teamNames);
    if (team == null) {
      warnings.push(`Could not tell which team "${name}" is on. Use 1 or 2.`);
      return;
    }
    const order = num(record.order ?? record.position ?? record.faceoff_order);
    teams[team].push({
      name: name.slice(0, 24),
      order: order == null ? index + 1 : order,
      index,
    });
  });
  if (!teams[0].length && !teams[1].length) return null;
  return teams.map((list, index) => {
    if (!list.length) {
      warnings.push(`${teamNames[index]} has no players, so a placeholder was added.`);
      return ['Player 1'];
    }
    list.sort((a, b) => a.order - b.order || a.index - b.index);
    return list.map((player) => player.name);
  });
}

function bucketFor(map, number) {
  if (!map.has(number)) {
    map.set(number, {
      number,
      question: '',
      multiplier: null,
      answerCount: null,
      answers: [],
      order: number,
    });
  }
  return map.get(number);
}

function parseRounds(roundsGrid, answersGrid, warnings) {
  const roundRecords = roundsGrid ? rowsOf(roundsGrid).records : [];
  const answerRecords = answersGrid ? rowsOf(answersGrid).records : [];
  if (!roundRecords.length && !answerRecords.length) return null;
  const byNumber = new Map();

  roundRecords.forEach((record, index) => {
    const question = String(record.question ?? record.prompt ?? record.survey ?? '').trim().replace(/\s+/g, ' ');
    if (!question) return;
    const number = num(record.round ?? record.number ?? record.round_number) ?? index + 1;
    const item = bucketFor(byNumber, number);
    item.question = question;
    item.multiplier = num(record.multiplier ?? record.multiply ?? record.points_multiplier);
    item.answerCount = num(record.answer_count ?? record.answers ?? record.top_answers ?? record.board_size);
    item.order = index;
  });

  answerRecords.forEach((record, index) => {
    const text = String(record.answer ?? record.text ?? record.response ?? '').trim().replace(/\s+/g, ' ');
    if (!text) return;
    const number = num(record.round ?? record.round_number);
    if (number == null) {
      warnings.push('An answer is missing a round number and was skipped.');
      return;
    }
    const points = num(record.points ?? record.score ?? record.pts);
    const rank = num(record.rank ?? record.place ?? record.position);
    bucketFor(byNumber, number).answers.push({
      text: text.slice(0, 48),
      points: points == null ? 0 : Math.max(0, Math.round(points)),
      aliases: splitAliases(record.also_accept ?? record.aliases ?? record.accept ?? record.also),
      rank: rank == null ? index + 1 : rank,
      order: index,
    });
  });

  for (const item of byNumber.values()) {
    if (!item.question && item.answers.length) {
      warnings.push(`Round ${item.number} has answers but no question, so it was skipped.`);
    }
  }

  const rounds = [...byNumber.values()]
    .filter((round) => round.question)
    .sort((a, b) => a.number - b.number || a.order - b.order);

  if (!rounds.length) {
    warnings.push('The Rounds tab has no questions, so the built-in show was kept.');
    return null;
  }
  return rounds;
}

function finalize(bank, warnings) {
  const answerCount = clampInt(bank.answerCount || 10, 1, 10);
  const strikes = clampInt(bank.strikes || 3, 1, 5);
  let rounds = bank.rounds.map((round, index) => {
    const capSource = round.answerCount == null ? answerCount : round.answerCount;
    const cap = clampInt(capSource, 1, 10);
    const multiplier = round.multiplier == null ? defaultMultiplier(index) : clampInt(round.multiplier, 1, 5);
    const answers = (round.answers || [])
      .slice()
      .sort((a, b) => a.rank - b.rank || a.order - b.order)
      .slice(0, cap)
      .map((answer) => ({
        text: String(answer.text).slice(0, 48),
        points: answer.points,
        aliases: answer.aliases || [],
      }));
    return {
      question: String(round.question).slice(0, 140),
      multiplier,
      answers,
    };
  }).filter((round) => {
    if (round.answers.length) return true;
    warnings.push(`"${round.question}" has no answers, so that round was skipped.`);
    return false;
  });

  if (!rounds.length) {
    warnings.push('No playable rounds were found. The built-in questions were restored.');
    const fallback = freshBank();
    fallback.teamNames = bank.teamNames.slice();
    fallback.players = bank.players.map((team) => team.slice());
    fallback.title = bank.title;
    fallback.tagline = bank.tagline;
    fallback.answerCount = answerCount;
    fallback.strikes = strikes;
    fallback.roundsToPlay = bank.roundsToPlay;
    fallback.roundsPerGame = bank.roundsPerGame;
    return finalize(fallback, warnings);
  }

  if (bank.roundsToPlay != null) {
    const want = Math.max(1, Math.floor(bank.roundsToPlay));
    if (want < rounds.length) rounds = rounds.slice(0, want);
    else if (want > rounds.length) {
      warnings.push(`rounds_to_play is ${want}, but only ${rounds.length} questions are ready.`);
    }
  }

  const teams = [0, 1].map((index) => ({
    name: String(bank.teamNames[index] || `Team ${index + 1}`).slice(0, 24),
    players: (bank.players[index] || []).slice(0, 12).map((name) => String(name).slice(0, 24)),
  }));
  for (const team of teams) {
    if (!team.players.length) team.players = ['Player 1'];
  }

  const counts = [...new Set(rounds.map((round) => round.answers.length))];
  const show = {
    title: String(bank.title || 'Festive Feud').slice(0, 40),
    tagline: String(bank.tagline || '').slice(0, 80),
    answerCount,
    strikes,
    roundsPerGame: Math.min(Math.max(1, bank.roundsPerGame || rounds.length), rounds.length),
    teams,
    rounds,
    warnings,
    boardLabel: counts.length === 1 ? `Top ${counts[0]}` : `Up to ${answerCount}`,
  };
  show.hash = showHash(show);
  return show;
}

export function buildShow({
  settingsGrid = null,
  playersGrid = null,
  roundsGrid = null,
  answersGrid = null,
  online = false,
} = {}) {
  const warnings = [];
  const bank = freshBank();
  const source = {
    online,
    settingsFromSheet: false,
    playersFromSheet: false,
    roundsFromSheet: false,
  };

  if (isSettingsGrid(settingsGrid)) {
    applySettings(bank, settingsGrid, warnings);
    source.settingsFromSheet = true;
  }
  if (isPlayersGrid(playersGrid)) {
    const players = parsePlayers(playersGrid, bank.teamNames, warnings);
    if (players) {
      bank.players = players;
      source.playersFromSheet = true;
    }
  }
  if (isRoundsGrid(roundsGrid) || isAnswersGrid(answersGrid)) {
    const rounds = parseRounds(
      isRoundsGrid(roundsGrid) ? roundsGrid : null,
      isAnswersGrid(answersGrid) ? answersGrid : null,
      warnings,
    );
    if (rounds) {
      bank.rounds = rounds;
      source.roundsFromSheet = true;
      if (!bank.roundsExplicit) bank.roundsToPlay = null;
    }
  }

  const show = finalize(bank, warnings);
  show.source = source;
  return show;
}

export function defaultShow() {
  return buildShow({ online: false });
}

export function sourceMessage(show) {
  const source = show.source || {};
  if (!source.online) return 'Could not reach the Google Sheet. This is the built-in Christmas show.';
  if (source.roundsFromSheet && (source.settingsFromSheet || source.playersFromSheet)) {
    return 'Loaded from your Google Sheet.';
  }
  if (source.roundsFromSheet) return 'Questions loaded from your Google Sheet.';
  if (source.settingsFromSheet || source.playersFromSheet) {
    return 'Using your Google Sheet, with the built-in Christmas questions.';
  }
  return 'The sheet is connected, but the show tabs are empty, so this is the built-in Christmas show.';
}

export function templateGrids() {
  const settings = [
    ['setting', 'value', 'what_it_does'],
    ['game_title', BANK.title, 'Name on the TV'],
    ['tagline', BANK.tagline, 'Line under the name'],
    ['team_1_name', BANK.teamNames[0], 'Team on the left'],
    ['team_2_name', BANK.teamNames[1], 'Team on the right'],
    ['answer_count', BANK.answerCount, 'How many top answers each question shows, from 1 to 10'],
    ['strikes', BANK.strikes, 'Misses before the other team can steal'],
    ['rounds_to_play', BANK.roundsToPlay, 'How many questions to use in all. Blank means every question.'],
    ['rounds_per_game', BANK.roundsPerGame, 'Rounds in each game. At the end of a game the host can play the next one.'],
  ];
  const players = [['team', 'name', 'order']];
  BANK.players.forEach((names, team) => {
    names.forEach((name, index) => players.push([team + 1, name, index + 1]));
  });
  const rounds = [['round', 'question', 'multiplier', 'answer_count']];
  const answers = [['round', 'rank', 'answer', 'points', 'also_accept']];
  BANK.rounds.forEach((round, roundIndex) => {
    const number = roundIndex + 1;
    rounds.push([number, round.question, round.multiplier, '']);
    round.answers.forEach(([text, points, aliases], index) => {
      answers.push([number, index + 1, text, points, aliases]);
    });
  });
  return { Settings: settings, Players: players, Rounds: rounds, Answers: answers };
}

export function gridFromGviz(payload) {
  if (!payload || payload.status !== 'ok' || !payload.table) return null;
  const headers = (payload.table.cols || []).map((column) => column.label || '');
  const rows = (payload.table.rows || []).map((row) => headers.map((_, index) => {
    const cell = row.c && row.c[index];
    if (!cell || cell.v == null) return '';
    return cell.v;
  }));
  if (!headers.some((header) => String(header).trim()) && !rows.length) return null;
  return [headers, ...rows];
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((line) => line.some((value) => String(value).trim() !== ''));
}

export function toCsv(grid) {
  return grid.map((row) => row.map((value) => {
    const text = String(value ?? '');
    if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }).join(',')).join('\n');
}
