/**
 * Connectivity for the app — the part of the web's offline.js the screens use.
 * (The web's service-worker cache has no counterpart: the app's screens keep
 * their last data in memory, and the API client reports each request.)
 *
 * The api client calls `reportConnectivity` after every request; the offline
 * banner subscribes. A network failure flips to offline immediately; the next
 * request that reaches the server flips back.
 */
let online = true;
const listeners = new Set();

export function isOnline() {
  return online;
}

export function subscribeConnectivity(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function reportConnectivity(reachable) {
  if (reachable === online) return;
  online = reachable;
  listeners.forEach((fn) => {
    try { fn(online); } catch { /* listener's problem */ }
  });
}
