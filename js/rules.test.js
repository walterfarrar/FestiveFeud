import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { CHANNEL } from './config.js';
import { BANK } from './defaults.js';
import { bodyOf, compareCopies, nextStamp } from './merge.js';
import {
  awardWord,
  createTable,
  currentRound,
  faceoffUp,
  gameInfo,
  gamesLabel,
  onStage,
  playerName,
  reduce,
  roundPot,
  statusLine,
} from './game.js';
import {
  buildShow,
  defaultShow,
  gridFromGviz,
  parseCsv,
  templateGrids,
} from './show.js';

function shape(show) {
  return {
    title: show.title,
    tagline: show.tagline,
    strikes: show.strikes,
    answerCount: show.answerCount,
    teams: show.teams,
    rounds: show.rounds,
  };
}

function ready(state, show) {
  return reduce(state, { type: 'go' }, show);
}

function playableShow(patch = {}) {
  const show = defaultShow();
  return { ...show, ...patch, rounds: patch.rounds || show.rounds };
}

describe('the built-in show', () => {
  it('plays six rounds of the top 10, with sample families', () => {
    const show = defaultShow();
    assert.equal(show.rounds.length, 6);
    assert.equal(show.answerCount, 10);
    assert.equal(show.strikes, 3);
    assert.equal(show.teams[0].name, 'Reindeer');
    assert.equal(show.teams[1].name, 'Elves');
    assert.deepEqual(show.teams[0].players, ['Dasher', 'Dancer', 'Prancer', 'Vixen']);
    assert.equal(show.rounds[0].answers.length, 10);
    assert.equal(show.rounds[0].answers[0].text, 'Cookies');
    assert.deepEqual(show.rounds.map((round) => round.multiplier), [1, 1, 1, 2, 2, 2]);
  });

  it('gives every built-in survey 100 points', () => {
    for (const round of BANK.rounds) {
      const total = round.answers.reduce((sum, answer) => sum + answer[1], 0);
      assert.equal(total, 100, round.question);
      assert.equal(round.answers.length, 10, round.question);
    }
  });

  it('matches the sheet template', () => {
    const grids = templateGrids();
    const fromSheet = buildShow({ ...named(grids), online: true });
    assert.deepEqual(shape(fromSheet), shape(defaultShow()));
    assert.equal(fromSheet.source.roundsFromSheet, true);
    assert.equal(fromSheet.source.settingsFromSheet, true);
  });
});

function named(grids) {
  return {
    settingsGrid: grids.Settings,
    playersGrid: grids.Players,
    roundsGrid: grids.Rounds,
    answersGrid: grids.Answers,
  };
}

describe('sheet settings', () => {
  it('caps the board when answer_count changes and keeps rank 1', () => {
    const grids = templateGrids();
    grids.Settings = grids.Settings.map((row) => (
      row[0] === 'answer_count' ? ['answer_count', 5, row[2]] : row
    ));
    const show = buildShow({ ...named(grids), online: true });
    assert.equal(show.rounds[0].answers.length, 5);
    assert.equal(show.rounds[0].answers[0].text, 'Cookies');
    assert.equal(show.rounds[0].answers[4].text, 'Hot cocoa');
    assert.equal(show.boardLabel, 'Top 5');
  });

  it('lets one round show fewer answers than the rest', () => {
    const grids = templateGrids();
    grids.Rounds = grids.Rounds.map((row) => (
      row[0] === 2 ? [2, row[1], row[2], 4] : row
    ));
    const show = buildShow({ ...named(grids), online: true });
    assert.equal(show.rounds[1].answers.length, 4);
    assert.equal(show.rounds[0].answers.length, 10);
    assert.equal(show.boardLabel, 'Up to 10');
  });

  it('plays every sheet question when rounds_to_play is left off', () => {
    const grids = templateGrids();
    grids.Settings = grids.Settings.filter((row) => row[0] !== 'rounds_to_play');
    const show = buildShow({ ...named(grids), online: true });
    assert.equal(show.rounds.length, 10);
    assert.equal(show.rounds[9].multiplier, 3);
  });

  it('changes team names without throwing away the built-in questions', () => {
    const show = buildShow({
      online: true,
      settingsGrid: [
        ['setting', 'value'],
        ['team_1_name', 'Snowmen'],
        ['rounds_to_play', 10],
        ['answer_count', 8],
      ],
    });
    assert.equal(show.teams[0].name, 'Snowmen');
    assert.equal(show.teams[1].name, 'Elves');
    assert.equal(show.teams[0].players[0], 'Dasher');
    assert.equal(show.rounds.length, 10);
    assert.equal(show.rounds[0].answers.length, 8);
    assert.equal(show.rounds[0].answers[7].text, 'Oranges');
    assert.equal(show.source.roundsFromSheet, false);
  });

  it('reads a gviz payload and ignores a blank tab', () => {
    const grid = gridFromGviz({
      status: 'ok',
      table: {
        cols: [{ label: 'setting' }, { label: 'value' }],
        rows: [{ c: [{ v: 'strikes' }, { v: 2 }] }],
      },
    });
    const show = buildShow({ settingsGrid: grid, online: true });
    assert.equal(show.strikes, 2);
    assert.equal(gridFromGviz({
      status: 'ok',
      table: { cols: [{ label: '' }], rows: [] },
    }), null);
  });

  it('assigns players by team name or number, in face-off order', () => {
    const show = buildShow({
      online: true,
      settingsGrid: [['setting', 'value'], ['team_2_name', 'Cocoa Crew']],
      playersGrid: [
        ['team', 'name', 'order'],
        ['Cocoa Crew', 'Nia', 2],
        [1, 'Grandma', 1],
        ['2', 'Sam', 1],
        ['Reindeer', 'Wes', 2],
      ],
    });
    assert.deepEqual(show.teams[0].players, ['Grandma', 'Wes']);
    assert.deepEqual(show.teams[1].players, ['Sam', 'Nia']);
  });

  it('keeps the board in rank order even when a lower answer is worth more', () => {
    const show = buildShow({
      online: true,
      roundsGrid: [['round', 'question', 'multiplier', 'answer_count'], [1, 'Name a cookie', 2, '']],
      answersGrid: [
        ['round', 'rank', 'answer', 'points', 'also_accept'],
        [1, 2, 'Sugar', 40, ''],
        [1, 1, 'Ginger', 5, 'gingerbread'],
      ],
    });
    assert.equal(show.rounds.length, 1);
    assert.equal(show.rounds[0].multiplier, 2);
    assert.deepEqual(show.rounds[0].answers.map((answer) => answer.text), ['Ginger', 'Sugar']);
    assert.deepEqual(show.rounds[0].answers[0].aliases, ['gingerbread']);
  });

  it('round-trips the csv templates', () => {
    const expected = templateGrids();
    for (const [name, grid] of Object.entries(expected)) {
      const file = readFileSync(new URL(`../sheet/${name}.csv`, import.meta.url), 'utf8');
      assert.deepEqual(parseCsv(file), grid.map((row) => row.map((value) => String(value))));
    }
  });
});

describe('face-off, strikes, and stealing', () => {
  const show = defaultShow();

  function start() {
    return ready(reduce({ ...createTable(show).state }, { type: 'start' }, show), show);
  }

  it('gives the face-off to whoever rang in with a board answer', () => {
    let state = start();
    assert.equal(faceoffUp(state), null);
    assert.match(statusLine(state, show), /Ring in/);
    state = reduce(state, { type: 'pick', team: 1, rank: 4 }, show);
    assert.equal(state.phase, 'pass');
    assert.equal(state.faceoffWinner, 1);
    assert.equal(state.faceoffNames[1], 'Buddy');
    assert.equal(state.revealed[4], true);
    assert.equal(state.revealed.filter(Boolean).length, 1);
    assert.equal(roundPot(state, show), currentRound(state, show).answers[4].points);
    assert.deepEqual(state.scores, [0, 0]);
    const ignored = reduce(state, { type: 'pick', team: 0, rank: 0 }, show);
    assert.equal(ignored, state);
  });

  it('lets the other player answer only after a miss', () => {
    let state = start();
    state = reduce(state, { type: 'pick', team: 0, rank: null }, show);
    assert.equal(state.phase, 'faceoff');
    assert.equal(faceoffUp(state), 1);
    assert.equal(state.revealed.every((on) => !on), true);
    assert.match(statusLine(state, show), /Dasher missed\. Buddy, you're up/);
    state = reduce(state, { type: 'pick', team: 1, rank: 3 }, show);
    assert.equal(state.phase, 'pass');
    assert.equal(state.faceoffWinner, 1);
    assert.equal(state.revealed[3], true);
    assert.equal(state.revealed.filter(Boolean).length, 1);
  });

  it('asks the host who plays when neither answer is on the board', () => {
    let miss = start();
    miss = reduce(miss, { type: 'pick', team: 0, rank: null }, show);
    assert.equal(miss.strikes, 0);
    miss = reduce(miss, { type: 'pick', team: 1, rank: null }, show);
    assert.equal(miss.strikes, 0);
    assert.equal(miss.phase, 'faceoff-decide');
    assert.equal(miss.decideReason, 'miss');
    assert.match(statusLine(miss, show), /Who plays/);
    miss = reduce(miss, { type: 'faceoffWinner', team: 0 }, show);
    assert.equal(miss.phase, 'pass');
    assert.equal(miss.faceoffWinner, 0);
    assert.equal(roundPot(miss, show), 0);
    assert.equal(miss.revealed.every((on) => !on), true);
  });

  it('banks a sweep for the team in control, times the round multiplier', () => {
    const short = playableShow({
      strikes: 3,
      rounds: [{
        question: 'Name a cookie',
        multiplier: 2,
        answers: [
          { text: 'Ginger', points: 10, aliases: [] },
          { text: 'Sugar', points: 8, aliases: [] },
        ],
      }],
    });
    let state = ready(reduce(createTable(short).state, { type: 'start' }, short), short);
    state = reduce(state, { type: 'pick', team: 0, rank: 0 }, short);
    state = reduce(state, { type: 'pick', team: 1, rank: null }, short);
    state = reduce(state, { type: 'pass', choice: 'pass' }, short);
    assert.equal(state.control, 1);
    state = reduce(state, { type: 'reveal', rank: 1 }, short);
    assert.equal(state.phase, 'award');
    assert.equal(state.award.reason, 'sweep');
    assert.equal(state.award.team, 1);
    assert.equal(state.award.base, 18);
    assert.equal(state.award.total, 36);
    assert.deepEqual(state.scores, [0, 36]);
  });

  it('awards a one-answer board as soon as the face-off lands', () => {
    const tiny = playableShow({
      rounds: [{ question: 'Name Santa', multiplier: 1, answers: [{ text: 'Santa', points: 50, aliases: [] }] }],
    });
    let state = ready(reduce(createTable(tiny).state, { type: 'start' }, tiny), tiny);
    state = reduce(state, { type: 'pick', team: 1, rank: 0 }, tiny);
    state = reduce(state, { type: 'pick', team: 0, rank: null }, tiny);
    assert.equal(state.phase, 'award');
    assert.equal(state.award.reason, 'sweep');
    assert.equal(state.award.team, 1);
    assert.equal(awardWord(state.award.reason), 'Sweep');
  });

  it('opens a steal after the last miss, and the steal can take or leave the pot', () => {
    const short = playableShow({
      strikes: 1,
      rounds: [{
        question: 'Name a treat',
        multiplier: 2,
        answers: [
          { text: 'Cookie', points: 10, aliases: [] },
          { text: 'Fudge', points: 8, aliases: [] },
        ],
      }],
    });
    let state = ready(reduce(createTable(short).state, { type: 'start' }, short), short);
    state = reduce(state, { type: 'pick', team: 0, rank: 0 }, short);
    state = reduce(state, { type: 'pick', team: 1, rank: null }, short);
    state = reduce(state, { type: 'pass', choice: 'pass' }, short);
    assert.equal(state.control, 1);
    state = reduce(state, { type: 'strike' }, short);
    assert.equal(state.phase, 'steal');
    assert.deepEqual(state.scores, [0, 0]);

    const stolen = reduce(state, { type: 'steal', rank: 1 }, short);
    assert.equal(stolen.award.reason, 'steal');
    assert.equal(stolen.award.team, 0);
    assert.equal(stolen.award.total, 36);
    assert.deepEqual(stolen.scores, [36, 0]);

    const held = reduce(state, { type: 'steal', rank: null }, short);
    assert.equal(held.strikes, 1);
    assert.equal(held.award.reason, 'hold');
    assert.equal(held.award.team, 1);
    assert.equal(held.award.total, 20);
    assert.equal(held.revealed[1], false);
    assert.deepEqual(held.scores, [0, 20]);
    assert.equal(awardWord('hold'), 'No steal');

    const shown = reduce(held, { type: 'reveal', rank: 1 }, short);
    assert.equal(shown.phase, 'award');
    assert.equal(shown.revealed[1], true);
    assert.equal(shown.award.total, 20);
    assert.deepEqual(shown.scores, [0, 20]);
    assert.equal(reduce(shown, { type: 'reveal', rank: 1 }, short), shown);
    assert.equal(reduce(stolen, { type: 'reveal', rank: 1 }, short), stolen);

    const wide = playableShow({
      strikes: 1,
      rounds: [{
        question: 'Name a treat',
        multiplier: 2,
        answers: [
          { text: 'Cookie', points: 10, aliases: [] },
          { text: 'Fudge', points: 8, aliases: [] },
          { text: 'Pie', points: 4, aliases: [] },
        ],
      }],
    });
    let taken = ready(reduce(createTable(wide).state, { type: 'start' }, wide), wide);
    taken = reduce(taken, { type: 'pick', team: 0, rank: 0 }, wide);
    taken = reduce(taken, { type: 'pass', choice: 'pass' }, wide);
    taken = reduce(taken, { type: 'strike' }, wide);
    taken = reduce(taken, { type: 'steal', rank: 1 }, wide);
    assert.equal(taken.award.reason, 'steal');
    assert.equal(taken.revealed[2], false);
    assert.equal(taken.award.total, 36);
    const rest = reduce(taken, { type: 'reveal', rank: 2 }, wide);
    assert.equal(rest.phase, 'award');
    assert.equal(rest.revealed[2], true);
    assert.equal(rest.award.total, 36);
    assert.deepEqual(rest.scores, [36, 0]);
  });

  it('rotates face-off players and ends the show', () => {
    const table = createTable(show);
    table.dispatch({ type: 'start' });

    table.dispatch({ type: 'go' });
    table.dispatch({ type: 'pick', team: 0, rank: 0 });
    table.dispatch({ type: 'pick', team: 1, rank: null });
    table.dispatch({ type: 'pass', choice: 'play' });
    for (let rank = 1; rank < 10; rank += 1) table.dispatch({ type: 'reveal', rank });
    assert.equal(table.state.phase, 'award');
    assert.equal(table.state.scores[0], 100);
    table.dispatch({ type: 'next' });
    assert.equal(table.state.phase, 'matchup');
    assert.deepEqual(onStage(table.state, show), ['Dancer', 'Jingle']);
    assert.match(statusLine(table.state, show), /Dancer vs Jingle/);
    assert.equal(table.dispatch({ type: 'pick', team: 0, rank: 0 }).phase, 'matchup');
    table.dispatch({ type: 'go' });
    assert.equal(table.state.phase, 'faceoff');
    assert.equal(table.state.roundIndex, 1);
    assert.deepEqual(table.state.faceoffNames, ['Dancer', 'Jingle']);
    assert.deepEqual(table.state.scores, [100, 0]);

    const finale = playableShow({
      rounds: [{
        question: 'Only round',
        multiplier: 1,
        answers: [{ text: 'Bells', points: 9, aliases: [] }, { text: 'Bows', points: 4, aliases: [] }],
      }],
    });
    let state = ready(reduce(createTable(finale).state, { type: 'start' }, finale), finale);
    state = reduce(state, { type: 'pick', team: 0, rank: 0 }, finale);
    state = reduce(state, { type: 'pick', team: 1, rank: 1 }, finale);
    state = reduce(state, { type: 'pass', choice: 'play' }, finale);
    state = reduce(state, { type: 'reveal', rank: 1 }, finale);
    assert.equal(state.phase, 'award');
    state = reduce(state, { type: 'next' }, finale);
    assert.equal(state.phase, 'done');
    assert.equal(state.winner, 0);
  });

  it('undoes a bad strike without losing the pot', () => {
    const table = createTable(show);
    table.dispatch({ type: 'start' });

    table.dispatch({ type: 'go' });
    table.dispatch({ type: 'pick', team: 0, rank: 0 });
    table.dispatch({ type: 'pick', team: 1, rank: null });
    table.dispatch({ type: 'pass', choice: 'play' });
    table.dispatch({ type: 'strike' });
    assert.equal(table.state.strikes, 1);
    table.dispatch({ type: 'undo' });
    assert.equal(table.state.strikes, 0);
    assert.equal(roundPot(table.state, show), 30);
    table.dispatch({ type: 'undo' });
    assert.equal(table.state.phase, 'pass');
  });
});

describe('who is answering', () => {
  const show = playableShow();
  const teamOf = (team) => show.teams[team].players;

  it('shows both face-off players, then only the family that won', () => {
    let state = ready(reduce(createTable(show).state, { type: 'start' }, show), show);
    assert.deepEqual(onStage(state, show), [teamOf(0)[0], teamOf(1)[0]]);
    state = reduce(state, { type: 'pick', team: 0, rank: 0 }, show);
    assert.equal(state.phase, 'pass');
    assert.deepEqual(onStage(state, show), [teamOf(0)[0], null]);
  });

  it('moves to the next family member after the face-off winner plays, and on down the line', () => {
    let state = ready(reduce(createTable(show).state, { type: 'start' }, show), show);
    state = reduce(state, { type: 'pick', team: 0, rank: 0 }, show);
    state = reduce(state, { type: 'pass', choice: 'play' }, show);
    assert.deepEqual(onStage(state, show), [teamOf(0)[1], null]);
    assert.match(statusLine(state, show), new RegExp(`${teamOf(0)[1]}'s turn`));
    state = reduce(state, { type: 'reveal', rank: 1 }, show);
    assert.deepEqual(onStage(state, show), [teamOf(0)[2], null]);
    state = reduce(state, { type: 'strike' }, show);
    assert.deepEqual(onStage(state, show), [teamOf(0)[3], null]);
  });

  it('starts the other family after their own face-off player when control is passed', () => {
    let state = ready(reduce(createTable(show).state, { type: 'start' }, show), show);
    state = reduce(state, { type: 'pick', team: 0, rank: 0 }, show);
    state = reduce(state, { type: 'pass', choice: 'pass' }, show);
    assert.deepEqual(onStage(state, show), [null, teamOf(1)[1]]);
  });

  it('names only the stealing family during a steal', () => {
    let state = ready(reduce(createTable(show).state, { type: 'start' }, show), show);
    state = reduce(state, { type: 'pick', team: 0, rank: 0 }, show);
    state = reduce(state, { type: 'pass', choice: 'play' }, show);
    for (let i = 0; i < show.strikes; i += 1) state = reduce(state, { type: 'strike' }, show);
    assert.equal(state.phase, 'steal');
    assert.deepEqual(onStage(state, show), [null, teamOf(1)[1]]);
    state = reduce(state, { type: 'steal', rank: null }, show);
    assert.deepEqual(onStage(state, show), [null, null]);
  });
});

describe('games of three rounds', () => {
  const show = playableShow();

  function finishRound(state) {
    let next = state.phase === 'matchup' ? ready(state, show) : state;
    next = reduce(next, { type: 'pick', team: 0, rank: 0 }, show);
    next = reduce(next, { type: 'pass', choice: 'play' }, show);
    next = reduce(next, { type: 'strike' }, show);
    next = reduce(next, { type: 'strike' }, show);
    next = reduce(next, { type: 'strike' }, show);
    next = reduce(next, { type: 'steal', rank: null }, show);
    assert.equal(next.phase, 'award');
    return reduce(next, { type: 'next' }, show);
  }

  it('splits six questions into two games of three', () => {
    assert.equal(show.rounds.length, 6);
    assert.equal(show.roundsPerGame, 3);
    assert.equal(gamesLabel(show), '2 games of 3 rounds');
  });

  it('ends the first game after three rounds, then plays the next three with a fresh score', () => {
    let state = ready(reduce(createTable(show).state, { type: 'start' }, show), show);
    state = finishRound(state);
    state = finishRound(state);
    assert.equal(state.roundIndex, 2);
    state = finishRound(state);
    assert.equal(state.phase, 'done');
    assert.ok(state.scores[0] > 0);
    assert.equal(gameInfo(state, show).hasNext, true);

    state = ready(reduce(state, { type: 'again' }, show), show);
    assert.equal(state.phase, 'faceoff');
    assert.equal(state.roundIndex, 3);
    assert.deepEqual(state.scores, [0, 0]);
    assert.equal(gameInfo(state, show).number, 2);
    assert.equal(gameInfo(state, show).roundNumber, 1);
    assert.notEqual(state.faceoffNames[0], playerName(show, 0, 0));

    state = finishRound(finishRound(finishRound(state)));
    assert.equal(state.phase, 'done');
    assert.equal(gameInfo(state, show).hasNext, false);
    state = ready(reduce(state, { type: 'again' }, show), show);
    assert.equal(state.roundIndex, 0);
  });

  it('reads rounds_per_game from the sheet', () => {
    const grids = templateGrids();
    grids.Settings = grids.Settings.map((row) => (row[0] === 'rounds_per_game' ? ['rounds_per_game', 2, ''] : row));
    const sheetShow = buildShow({ settingsGrid: grids.Settings, online: true });
    assert.equal(sheetShow.roundsPerGame, 2);
    assert.equal(gamesLabel(sheetShow), '3 games of 2 rounds');
  });
});

describe('one game on every screen', () => {
  const show = playableShow();
  const lobby = createTable(show).state;
  const started = ready(reduce(lobby, { type: 'start' }, show), show);

  it('lets the copy that changed last replace an older one', () => {
    const tv = { stamp: 500, body: bodyOf(started, true) };
    const spare = { stamp: 0, body: bodyOf(lobby, true) };
    assert.equal(compareCopies(tv, spare), 1);
    assert.equal(compareCopies(spare, tv), -1);
  });

  it('treats two screens with the same game as agreeing', () => {
    const sent = JSON.parse(JSON.stringify(started));
    assert.equal(compareCopies({ stamp: 7, body: bodyOf(sent, true) }, { stamp: 7, body: bodyOf(started, true) }), 0);
  });

  it('settles a tie the same way on both screens', () => {
    const a = { stamp: 7, body: bodyOf(started, true) };
    const b = { stamp: 7, body: bodyOf(started, false) };
    assert.equal(compareCopies(a, b), -compareCopies(b, a));
    assert.notEqual(compareCopies(a, b), 0);
  });

  it('stamps a change with the time of the tap, and never goes backward', () => {
    assert.equal(nextStamp(0, 1000), 1000);
    assert.equal(nextStamp(1000, 1000), 1001);
    assert.equal(nextStamp(5000, 1000), 5001);
    assert.equal(nextStamp(5, undefined), 6);
  });

  it('keeps test pages on this computer away from the real game', () => {
    assert.equal(CHANNEL, 'festive-test');
  });
});
