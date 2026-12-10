import { SHEET_ID } from './config.js';
import { buildShow, gridFromGviz } from './show.js';

const TABS = ['Settings', 'Players', 'Rounds', 'Answers'];
// The ranked answers were pasted onto this tab before it could be renamed.
const ANSWERS_GID = '579880690';

function looksLikeAnswers(grid) {
  if (!grid || !grid.length) return false;
  const headers = grid[0].map((header) => String(header || '').trim().toLowerCase());
  return headers.includes('answer') && (headers.includes('rank') || headers.includes('points'));
}

function fetchQuery(query) {
  return new Promise((resolve) => {
    const script = document.createElement('script');
    let settled = false;
    window.google = window.google || {};
    window.google.visualization = window.google.visualization || {};
    window.google.visualization.Query = window.google.visualization.Query || {};
    const previous = window.google.visualization.Query.setResponse;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.remove();
      window.google.visualization.Query.setResponse = previous;
      resolve(result);
    };
    window.google.visualization.Query.setResponse = (payload) => {
      finish({ reached: true, grid: gridFromGviz(payload) });
    };
    const timer = setTimeout(() => finish({ reached: false, grid: null }), 8000);
    script.onerror = () => finish({ reached: false, grid: null });
    script.src = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&headers=1&${query}&_=${Date.now()}`;
    document.head.appendChild(script);
  });
}

function fetchGrid(tab) {
  return fetchQuery(`sheet=${encodeURIComponent(tab)}`);
}

export async function loadShow() {
  const grids = {};
  let online = false;
  for (const tab of TABS) {
    const result = await fetchGrid(tab);
    online = online || result.reached;
    grids[tab] = result.grid;
  }
  if (!looksLikeAnswers(grids.Answers)) {
    const byId = await fetchQuery(`gid=${ANSWERS_GID}`);
    online = online || byId.reached;
    if (looksLikeAnswers(byId.grid)) grids.Answers = byId.grid;
  }
  return buildShow({
    settingsGrid: grids.Settings,
    playersGrid: grids.Players,
    roundsGrid: grids.Rounds,
    answersGrid: grids.Answers,
    online,
  });
}
