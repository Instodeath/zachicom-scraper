let lastFetch = 0;
const MIN_GAP_MS = Number(process.env.FETCH_MIN_GAP_MS) || 400;

export async function rateLimitedFetch(url, options = {}) {
  const now = Date.now();
  const wait = Math.max(0, MIN_GAP_MS - (now - lastFetch));
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastFetch = Date.now();
  return fetch(url, options);
}
