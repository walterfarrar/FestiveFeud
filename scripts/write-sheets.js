import { mkdirSync, writeFileSync } from 'node:fs';
import { templateGrids, toCsv } from '../js/show.js';

const grids = templateGrids();
mkdirSync(new URL('../sheet/', import.meta.url), { recursive: true });

const readme = [
  ['Festive Feud'],
  [''],
  ['This sheet is the control panel for the game. The TV reads it when a show starts.'],
  ['Reload the TV after you edit. Do not rename the tabs or the header row.'],
  [''],
  ['Settings'],
  ['answer_count is how many top answers are on the board, from 1 to 10.'],
  ['rounds_to_play is how many questions you play, from the top of the Rounds tab. Blank means all of them.'],
  ['strikes is how many misses the playing team gets before a steal.'],
  ['team_1_name and team_2_name are the two families.'],
  [''],
  ['Players'],
  ['One row per person. Team is 1 or 2. Order is the face-off order. The first person faces off first.'],
  ['Add or remove rows to change the number of players.'],
  [''],
  ['Rounds'],
  ['One row per question. Multiplier is usually 1, then 2, then 3.'],
  ['Leave answer_count blank to use the Settings value, or set it to give that question its own board size.'],
  [''],
  ['Answers'],
  ['Rank 1 is the top answer. Points are the survey score. The board follows rank, not the points.'],
  ['also_accept is other ways a family might say that answer. Separate them with commas.'],
  [''],
  ['The sheet is readable by anyone with the link, because the public game site reads it.'],
  ['Party questions are fine. Do not put private information in it.'],
];

writeFileSync(new URL('../sheet/Read Me.csv', import.meta.url), `\uFEFF${toCsv(readme)}\n`);
for (const [name, grid] of Object.entries(grids)) {
  writeFileSync(new URL(`../sheet/${name}.csv`, import.meta.url), `\uFEFF${toCsv(grid)}\n`);
}
console.log('Wrote sheet templates.');
