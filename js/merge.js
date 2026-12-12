// There is one game. Every screen holds a copy of it, and the newest copy wins everywhere.
// A copy is { stamp, body }: stamp goes up each time the game changes, body is the game as text.

export function bodyOf(state, setup) {
  return JSON.stringify([state, setup !== false]);
}

// Above zero: their copy replaces ours. Below zero: ours replaces theirs. Zero: the same copy.
export function compareCopies(theirs, ours) {
  if (theirs.stamp !== ours.stamp) return theirs.stamp > ours.stamp ? 1 : -1;
  if (theirs.body === ours.body) return 0;
  return theirs.body > ours.body ? 1 : -1;
}

// The host's clock stamps each change, and a stamp never goes backward.
export function nextStamp(stamp, at) {
  return Math.max(stamp + 1, Number(at) || 0);
}
