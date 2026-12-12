import { CHANNEL } from './config.js';
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { SimplePool } from 'nostr-tools/pool';

const RELAYS = [
  'wss://nos.lol',
  'wss://nostr.mom',
  'wss://relay.primal.net',
];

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
    if (message.t === 'state' && role === 'host') onState?.(message);
    if (message.t === 'cmd' && role === 'board') onCommand?.(message);
    if (message.t === 'hello' && role === 'board') onHello?.(message);
  }

  if (channel) channel.onmessage = (event) => handle(event.data);

  const subscription = pool.subscribeMany(RELAYS, {
    kinds: [20000, 30078],
    '#t': [`ff${code}`],
    since: Math.floor(Date.now() / 1000) - 60 * 60 * 8,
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

  function send(message, store) {
    const body = { ...message, from: selfId, code, id: message.id || uid() };
    if (channel) channel.postMessage(body);
    const now = Math.floor(Date.now() / 1000);
    const event = finalizeEvent({
      kind: store ? 30078 : 20000,
      created_at: now,
      tags: [
        ['t', `ff${code}`],
        ['d', store ? `ffstate-${code}` : `fflive-${body.id}`],
        ['expiration', String(now + (store ? 8 * 60 * 60 : 90))],
      ],
      content: JSON.stringify(body),
    }, secret);
    Promise.any(pool.publish(RELAYS, event)).catch(() => {});
    return body;
  }

  report();

  return {
    hello() {
      send({ t: 'hello' }, false);
    },
    publishState(snapshot) {
      const id = uid();
      send({ t: 'state', ...snapshot, id }, true);
      send({ t: 'state', ...snapshot, id: uid() }, false);
    },
    publishCommand(envelope) {
      send({ t: 'cmd', ...envelope, id: uid() }, false);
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
