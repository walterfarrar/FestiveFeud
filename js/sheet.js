import { SHEET_ID } from './config.js';
import { buildShow, gridFromGviz } from './show.js';

const TABS = ['Settings', 'Players', 'Rounds', 'Answers'];

function fetchGrid(tab) {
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
    const stamp = Date.now();
    script.src = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(tab)}&_=${stamp}`;
    document.head.appendChild(script);
  });
}

export async function loadShow() {
  const grids = {};
  let online = false;
  for (const tab of TABS) {
    const result = await fetchGrid(tab);
    online = online || result.reached;
    grids[tab] = result.grid;
  }
  return buildShow({
    settingsGrid: grids.Settings,
    playersGrid: grids.Players,
    roundsGrid: grids.Rounds,
    answersGrid: grids.Answers,
    online,
  });
}
