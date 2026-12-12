// Live updates on the share link. The server sends a tiny "changed" signal whenever the trip's
// owner changes something; the page then fetches the trip again. Reconnects by itself, and
// catches up after a phone wakes from sleep or the connection drops.
const NOT_FOUND = 4404;
const GONE = 4410;

/**
 * watchTrip(token, { onChange, onGone })
 * onChange: fetch and redraw (called at most once per burst of changes)
 * onGone: the link was replaced or the trip deleted
 */
export function watchTrip(token, { onChange, onGone }) {
  if (!('WebSocket' in window)) return;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?token=${encodeURIComponent(token)}`;
  let socket = null;
  let retry = null;
  let delay = 1000;
  let missed = false; // was disconnected, so changes may have been missed
  let stopped = false;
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
    onGone?.();
  };

  function open() {
    if (stopped) return;
    socket = new WebSocket(url);
    socket.addEventListener('message', (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === 'ready') {
        delay = 1000;
        if (missed) changed();
        missed = false;
      } else if (msg.type === 'changed') changed();
      else if (msg.type === 'gone') stop();
    });
    socket.addEventListener('close', (e) => {
      if (e.code === NOT_FOUND || e.code === GONE) return stop();
      if (stopped) return;
      missed = true;
      retry = setTimeout(open, delay);
      delay = Math.min(delay * 2, 30000);
    });
  }

  // Back on the page after the phone slept: reconnect now instead of waiting for the next retry.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || stopped) return;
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
