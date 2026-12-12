// Live updates on the share link. Where the server offers a WebSocket (Docker, Fly, any normal
// Node host) it sends a tiny "changed" signal whenever the trip's owner changes something.
// Where it can't (Vercel's functions), the page instead asks every few seconds when the trip
// last changed. Either way the page then fetches the trip again and redraws.
const NOT_FOUND = 4404;
const GONE = 4410;
const POLL_MS = 8000;

/**
 * watchTrip(token, { socket, since, onChange, onGone })
 * socket: the server said it takes WebSockets (false on Vercel: check now and then instead)
 * since: the trip's updatedAt the page was drawn with (for the checking fallback)
 * onChange: fetch and redraw (called at most once per burst of changes)
 * onGone: the link was replaced or the trip deleted
 */
export function watchTrip(token, { socket: useSocket = true, since = null, onChange, onGone }) {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?token=${encodeURIComponent(token)}`;
  let socket = null;
  let retry = null;
  let delay = 1000;
  let everReady = false; // the server has a socket for us
  let missed = false; // was disconnected, so changes may have been missed
  let stopped = false;
  let polling = false;
  let pollTimer = null;
  let lastSeen = since ? String(since) : null;
  let pending = null;

  // A booking and its payment arrive as two changes a moment apart: redraw once.
  const changed = () => {
    clearTimeout(pending);
    pending = setTimeout(onChange, 250);
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(retry);
    clearTimeout(pollTimer);
    onGone?.();
  };

  // Fallback: ask when the trip last changed.
  async function check() {
    if (stopped) return;
    try {
      const res = await fetch(`/api/public/${encodeURIComponent(token)}/version`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (res.status === 404) return stop();
      if (res.ok) {
        const { updatedAt } = await res.json();
        if (lastSeen !== null && String(updatedAt) !== lastSeen) changed();
        lastSeen = String(updatedAt);
      }
    } catch {
      // offline for a moment: try again next time
    }
    schedule();
  }
  function schedule() {
    clearTimeout(pollTimer);
    // Only while someone is looking: a phone in a pocket doesn't keep asking.
    if (!stopped && document.visibilityState === 'visible') pollTimer = setTimeout(check, POLL_MS);
  }
  function startPolling() {
    if (polling || stopped) return;
    polling = true;
    check();
  }

  function open() {
    if (stopped || polling) return;
    if (!useSocket || !('WebSocket' in window)) return startPolling();
    socket = new WebSocket(url);
    socket.addEventListener('message', (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === 'ready') {
        everReady = true;
        delay = 1000;
        if (missed) changed();
        missed = false;
      } else if (msg.type === 'changed') changed();
      else if (msg.type === 'gone') stop();
    });
    socket.addEventListener('close', (e) => {
      if (e.code === NOT_FOUND || e.code === GONE) return stop();
      if (stopped) return;
      // Never got a socket at all: this host has none, so check by asking instead.
      if (!everReady) return startPolling();
      missed = true;
      retry = setTimeout(open, delay);
      delay = Math.min(delay * 2, 30000);
    });
  }

  // Back on the page after the phone slept: catch up straight away.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || stopped) return;
    if (polling) return check();
    if (!socket || socket.readyState === WebSocket.CLOSED) {
      clearTimeout(retry);
      delay = 1000;
      open();
    }
  });

  open();
}

/** A short "Just updated" note at the bottom of the screen. */
export function flash(text) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('p');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => el.classList.remove('show'), 2500);
}
