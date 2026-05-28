const cache = new Map();

export async function isAllowedByRobots(url) {
  if (process.env.IGNORE_ROBOTS === 'true') return true;
  try {
    const origin = new URL(url).origin;
    if (cache.has(origin)) return cache.get(origin);
    const robotsUrl = `${origin}/robots.txt`;
    const res = await fetch(robotsUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'GreenLeadBot/1.0' },
    });
    if (!res.ok) {
      cache.set(origin, true);
      return true;
    }
    const text = await res.text();
    const disallowed = text
      .split('\n')
      .filter((l) => /^disallow:/i.test(l.trim()))
      .map((l) => l.split(':')[1]?.trim().toLowerCase() || '');
    const path = new URL(url).pathname.toLowerCase();
    const blocked = disallowed.some((d) => d && d !== '/' && path.startsWith(d));
    cache.set(origin, !blocked);
    return !blocked;
  } catch {
    return true;
  }
}
