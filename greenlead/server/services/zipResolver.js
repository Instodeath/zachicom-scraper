import zipcodes from 'zipcodes';
import { findState, resolveStatesList, normalizeSearchLocation } from '../../data/usStates.js';

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** All ZIP records for a US state code (e.g. MI). */
export function getZipsForState(stateCode) {
  const code = String(stateCode || '').trim().toUpperCase();
  if (!code) return [];
  return zipcodes.lookupByState(code) || [];
}

/**
 * Pick ZIPs spread across a state (by latitude bands) so searches cover north/south/east/west.
 */
export function pickRandomZipsForState(stateCode, count = 10) {
  const all = getZipsForState(stateCode);
  if (!all.length) return [];

  const want = Math.max(1, Math.min(count, all.length));
  if (all.length <= want) {
    return shuffle(all).map((z) => z.zip);
  }

  const sorted = [...all].sort((a, b) => a.latitude - b.latitude);
  const picked = [];
  const step = sorted.length / want;

  for (let i = 0; i < want; i++) {
    const start = Math.floor(i * step);
    const end = Math.floor((i + 1) * step);
    const bucket = sorted.slice(start, Math.max(start + 1, end));
    const choice = bucket[Math.floor(Math.random() * bucket.length)];
    if (choice) picked.push(choice);
  }

  return [...new Set(picked.map((z) => z.zip))];
}

function stateFromLocationString(location) {
  const loc = String(location || '').trim();
  if (!loc) return null;

  const parts = loc.split(',').map((p) => p.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const st = findState(parts[i].replace(/\s+United States$/i, ''));
    if (st) return st;
  }
  return findState(loc);
}

/**
 * Resolve ZIP list from states, location string, or city+state code.
 */
export function resolveAutoZips({
  states = [],
  regions = [],
  location = '',
  city = '',
  stateCode = '',
  zipCount = 10,
} = {}) {
  const perState = Math.max(1, Math.min(Number(zipCount) || 10, 50));
  const zips = new Set();

  const stateList = resolveStatesList([
    ...states,
    ...regions,
    ...(stateCode ? [stateCode] : []),
  ]);

  for (const st of stateList) {
    for (const zip of pickRandomZipsForState(st.code, perState)) {
      zips.add(zip);
    }
  }

  if (zips.size > 0) return [...zips];

  const loc = [city, location].filter(Boolean).join(', ');
  const normalized = normalizeSearchLocation(loc || location);
  const inferred = stateFromLocationString(normalized);
  if (inferred) {
    return pickRandomZipsForState(inferred.code, perState);
  }

  if (city && stateCode) {
    const byCity = zipcodes.lookupByName(city, stateCode.toUpperCase());
    if (byCity?.length) {
      const sample = shuffle(byCity).slice(0, perState);
      return sample.map((z) => z.zip);
    }
  }

  return [];
}

export function describeZipSample(zips, context = {}) {
  const states = context.states?.length
    ? resolveStatesList(context.states).map((s) => s.code).join(', ')
    : context.stateCode || 'area';
  return `${zips.length} random ZIPs from ${states}`;
}
