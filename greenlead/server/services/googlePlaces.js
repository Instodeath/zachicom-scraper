import { getExpandedQueryList } from '../data/searchQueries.js';

const PLACES_BASE = 'https://places.googleapis.com/v1';

const INDUSTRY_CONTEXT =
  /landscap|lawn|yard|hardscape|mowing|tree care|irrigation|grounds|turf|arbor|mulch|sod|snow removal|sprinkler|paver|retaining wall|fertiliz|weed control|garden maint|grass cutting|outdoor living|stump grind/i;

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

import { normalizeSearchLocation } from '../../data/usStates.js';

function buildTextQuery(query, location) {
  const q = (query || 'landscaping').trim();
  const alreadyHasContext = INDUSTRY_CONTEXT.test(q);
  const base = alreadyHasContext ? q : `${q} landscaping lawn care`;
  const loc = normalizeSearchLocation(location);
  return loc ? `${base} in ${loc}` : base;
}

async function searchTextPage(textQuery, apiKey, { maxResultCount = 20, pageToken } = {}) {
  const body = {
    textQuery,
    maxResultCount: Math.min(maxResultCount, 20),
    languageCode: 'en',
  };
  if (pageToken) body.pageToken = pageToken;

  const res = await fetch(`${PLACES_BASE}/places:searchText`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': [
        'places.id',
        'places.displayName',
        'places.formattedAddress',
        'places.nationalPhoneNumber',
        'places.internationalPhoneNumber',
        'places.websiteUri',
        'places.businessStatus',
        'places.rating',
        'places.userRatingCount',
        'places.types',
        'places.googleMapsUri',
        'places.addressComponents',
        'nextPageToken',
      ].join(','),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    if (res.status === 403) throw new Error('Google API billing or permission denied (403)');
    throw new Error(`Google Places API error (${res.status}): ${err}`);
  }

  return res.json();
}

/** One query string, with optional pagination (up to 20 per page, Google max). */
export async function searchLandscapingBusinesses(query, location, apiKey, options = {}) {
  if (!apiKey) {
    throw new Error('GOOGLE_PLACES_API_KEY is missing. Add it to .env (see .env.example).');
  }

  const textQuery = buildTextQuery(query, location);
  const maxPages = options.maxPages ?? (Number(process.env.SCRAPE_MAX_PAGES) || 3);
  const byId = new Map();
  let pageToken;

  for (let page = 0; page < maxPages; page++) {
    const data = await searchTextPage(textQuery, apiKey, {
      maxResultCount: options.maxResultCount || 20,
      pageToken,
    });

    for (const p of data.places || []) {
      const n = normalizePlace(p);
      if (n.placeId) byId.set(n.placeId, n);
    }

    pageToken = data.nextPageToken;
    if (!pageToken) break;
    await delay(1200);
  }

  const places = [...byId.values()];
  if (!places.length) {
    throw new Error('No results found for this search — try a wider area or different terms');
  }
  return places;
}

/**
 * Run multiple related searches in the same area and dedupe by place ID.
 * Best way to get 50–100+ companies per city.
 */
export async function searchLandscapingExpanded(query, location, apiKey, options = {}) {
  if (!apiKey) {
    throw new Error('GOOGLE_PLACES_API_KEY is missing. Add it to .env (see .env.example).');
  }

  const useExpanded = options.expandQueries !== false;
  const queries = useExpanded
    ? getExpandedQueryList(query)
    : [query || 'landscaping'];

  const byId = new Map();
  const maxPages = options.maxPages ?? (Number(process.env.SCRAPE_MAX_PAGES) || 2);

  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    try {
      const places = await searchLandscapingBusinesses(q, location, apiKey, {
        ...options,
        maxPages: useExpanded ? maxPages : options.maxPages,
      });
      for (const p of places) {
        if (p.placeId) byId.set(p.placeId, p);
      }
    } catch (e) {
      if (!byId.size && i === queries.length - 1) throw e;
    }
    await delay(400);
  }

  const places = [...byId.values()];
  if (!places.length) {
    throw new Error('No results found — try a wider city name or more ZIP codes in Territory mode');
  }
  return places;
}

function normalizePlace(p) {
  const components = p.addressComponents || [];
  const get = (type) =>
    components.find((c) => c.types?.includes(type))?.longText || '';

  return {
    placeId: p.id?.replace('places/', '') || p.id,
    companyName: p.displayName?.text || 'Unknown',
    phone: p.nationalPhoneNumber || p.internationalPhoneNumber || null,
    addressFull: p.formattedAddress || null,
    city: get('locality') || get('sublocality'),
    state: get('administrative_area_level_1'),
    zip: get('postal_code'),
    websiteUrl: p.websiteUri || null,
    hasWebsite: Boolean(p.websiteUri),
    googleStatus: p.businessStatus || 'UNKNOWN',
    googleRating: p.rating ?? null,
    googleReviewCount: p.userRatingCount ?? 0,
    googleMapsUrl: p.googleMapsUri || null,
    types: p.types || [],
  };
}

export async function getPlaceDetails(placeId, apiKey) {
  const id = placeId.startsWith('places/') ? placeId : `places/${placeId}`;
  const res = await fetch(`${PLACES_BASE}/${id}`, {
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': [
        'id',
        'displayName',
        'formattedAddress',
        'nationalPhoneNumber',
        'websiteUri',
        'rating',
        'userRatingCount',
        'businessStatus',
        'googleMapsUri',
        'reviews',
      ].join(','),
    },
  });
  if (!res.ok) throw new Error(`Place details failed: ${res.status}`);
  const p = await res.json();
  return {
    placeId: p.id?.replace('places/', '') || p.id,
    companyName: p.displayName?.text,
    phone: p.nationalPhoneNumber,
    googleRating: p.rating,
    googleReviewCount: p.userRatingCount,
    googleStatus: p.businessStatus,
    googleMapsUrl: p.googleMapsUri,
    reviews: p.reviews || [],
  };
}
