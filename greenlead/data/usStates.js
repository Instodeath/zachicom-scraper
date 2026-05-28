/** US states + DC — shared by server and UI bundle. */

export const US_STATES = [
  { code: 'AL', name: 'Alabama' },
  { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' },
  { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' },
  { code: 'DE', name: 'Delaware' },
  { code: 'DC', name: 'District of Columbia' },
  { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' },
  { code: 'HI', name: 'Hawaii' },
  { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' },
  { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' },
  { code: 'KY', name: 'Kentucky' },
  { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' },
  { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' },
  { code: 'MN', name: 'Minnesota' },
  { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' },
  { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' },
  { code: 'NH', name: 'New Hampshire' },
  { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' },
  { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' },
  { code: 'OH', name: 'Ohio' },
  { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' },
  { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' },
  { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' },
  { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' },
  { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' },
  { code: 'WY', name: 'Wyoming' },
];

const BY_CODE = Object.fromEntries(US_STATES.map((s) => [s.code, s]));
const BY_NAME = Object.fromEntries(US_STATES.map((s) => [s.name.toLowerCase(), s]));

export const US_REGIONS = {
  northeast: {
    label: 'Northeast',
    codes: ['CT', 'ME', 'MA', 'NH', 'RI', 'VT', 'NY', 'NJ', 'PA'],
  },
  southeast: {
    label: 'Southeast',
    codes: ['DE', 'DC', 'FL', 'GA', 'MD', 'NC', 'SC', 'VA', 'WV', 'KY', 'TN', 'AL', 'MS', 'LA', 'AR'],
  },
  midwest: {
    label: 'Midwest',
    codes: ['IL', 'IN', 'IA', 'KS', 'MI', 'MN', 'MO', 'NE', 'ND', 'OH', 'SD', 'WI'],
  },
  southwest: {
    label: 'Southwest',
    codes: ['AZ', 'NM', 'TX', 'OK'],
  },
  west: {
    label: 'West',
    codes: ['CA', 'OR', 'WA', 'NV', 'ID', 'MT', 'WY', 'UT', 'CO', 'AK', 'HI'],
  },
  sunbelt: {
    label: 'Sun Belt',
    codes: ['AZ', 'CA', 'FL', 'GA', 'LA', 'NV', 'NM', 'NC', 'SC', 'TX'],
  },
  all: {
    label: 'All states + DC',
    codes: US_STATES.map((s) => s.code),
  },
};

export function regionsForUi() {
  return Object.entries(US_REGIONS).map(([key, r]) => ({
    key,
    label: r.label,
    codes: r.codes,
  }));
}

export function findState(token) {
  const t = String(token || '').trim();
  if (!t) return null;
  const upper = t.toUpperCase();
  if (BY_CODE[upper]) return BY_CODE[upper];
  const byName = BY_NAME[t.toLowerCase()];
  if (byName) return byName;
  const partial = US_STATES.find((s) => s.name.toLowerCase().startsWith(t.toLowerCase()));
  return partial || null;
}

export function formatStateSearchLocation(state) {
  return `${state.name}, United States`;
}

export function resolveStatesList(input) {
  const tokens = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === 'string' && item.includes(',')) {
        tokens.push(...item.split(/[\s,;]+/));
      } else tokens.push(item);
    }
  } else if (typeof input === 'string') {
    tokens.push(...input.split(/[\s,;]+/));
  }

  const out = [];
  const seen = new Set();

  for (const raw of tokens) {
    const key = String(raw || '').trim().toLowerCase();
    if (!key) continue;

    if (US_REGIONS[key]) {
      for (const code of US_REGIONS[key].codes) {
        const s = BY_CODE[code];
        if (s && !seen.has(s.code)) {
          seen.add(s.code);
          out.push(s);
        }
      }
      continue;
    }

    const state = findState(raw);
    if (state && !seen.has(state.code)) {
      seen.add(state.code);
      out.push(state);
    }
  }

  return out;
}

export function normalizeSearchLocation(location) {
  const loc = String(location || '').trim();
  if (!loc) return '';

  const parts = loc.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) {
    const only = parts[0];
    const asState = findState(only);
    if (asState) return formatStateSearchLocation(asState);
  }

  if (parts.length === 2) {
    const maybeState = findState(parts[1]);
    if (maybeState && parts[1].length <= 20) {
      return `${parts[0]}, ${maybeState.name}, United States`;
    }
  }

  if (!/united states|usa\b/i.test(loc)) {
    return `${loc}, United States`;
  }
  return loc;
}
