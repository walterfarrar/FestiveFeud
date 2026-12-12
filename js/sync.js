import { CHANNEL } from './config.js';
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { SimplePool } from 'nostr-tools/pool';

// Each of these was checked to take and pass along our messages. Any one of them is enough.
const RELAYS = [
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://relay.nostr.net',
  'wss://offchain.pub',
];

const LIVE = 20000;

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

export function pair({ role, onStatus, onCommand, onState, onHello }) {
  const code = CHANNEL;
  const selfId = uid();
  const secret = generateSecretKey();
  const seen = new Set();
  let relaysUp = 0;
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`ff-${code}`);
  const pool = new SimplePool({ enableReconnect: true, maxWaitForConnection: 8000 });

  function report() {
    onStatus?.({ relays: relaysUp });
  }

  function remember(id) {
    if (!id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > 400) seen.delete(seen.values().next().value);
    return true;
  }

  function handle(message) {
    if (!message || message.code !== code || message.from === selfId) return;
    if (!remember(message.id)) return;
    // Every screen hears the game: the host shows it, and a TV catches up from another TV.
    if (message.t === 'state') onState?.(message);
    if (message.t === 'cmd' && role === 'board') onCommand?.(message);
    if (message.t === 'hello' && role === 'board') onHello?.(message);
  }

  if (channel) channel.onmessage = (event) => handle(event.data);

  const subscription = pool.subscribeMany(RELAYS, {
    kinds: [LIVE],
    '#t': [`ff${code}`],
    // Live messages are not kept by the relays. The window only allows for a clock that is off.
    since: Math.floor(Date.now() / 1000) - 60 * 10,
  }, {
    onevent(event) {
      try {
        handle(JSON.parse(event.content));
      } catch {
        // Ignore anything that is not one of our messages.
      }
    },
    maxWait: 8000,
  });

  const statusTimer = setInterval(() => {
    try {
      let up = 0;
      for (const connected of pool.listConnectionStatus().values()) {
        if (connected) up += 1;
      }
      if (up !== relaysUp) {
        relaysUp = up;
        report();
      }
    } catch {
      // The pool reports status once a relay has been touched.
    }
  }, 700);

  function send(message) {
    const body = { ...message, from: selfId, code, id: message.id || uid() };
    if (channel) channel.postMessage(body);
    const now = Math.floor(Date.now() / 1000);
    const event = finalizeEvent({
      kind: LIVE,
      created_at: now,
      tags: [
        ['t', `ff${code}`],
        ['expiration', String(now + 90)],
      ],
      content: JSON.stringify(body),
    }, secret);
    Promise.any(pool.publish(RELAYS, event)).catch(() => {});
    return body;
  }

  report();

  return {
    hello() {
      send({ t: 'hello' });
    },
    publishState(snapshot) {
      send({ t: 'state', ...snapshot });
    },
    publishCommand(envelope) {
      send({ t: 'cmd', ...envelope });
    },
    close() {
      clearInterval(statusTimer);
      subscription.close();
      if (channel) channel.close();
      pool.close(RELAYS);
      pool.destroy();
    },
  };
}
