/**
 * Google Places text-search queries for landscaping / lawn leads.
 * Deep search runs each query in the target area and dedupes by place ID.
 */

export const DEFAULT_SCRAPE_QUERY = 'landscaping lawn care';

/** High-intent business types — each is a separate Places API search. */
export const EXPANDED_SCRAPE_QUERIES = [
  // Lawn care & mowing
  'lawn care service',
  'lawn mowing company',
  'lawn maintenance',
  'yard maintenance service',
  'grass cutting service',
  'lawn treatment company',

  // Landscaping general
  'landscaping company',
  'landscape contractor',
  'landscape maintenance',
  'landscape design build',
  'full service landscaping',
  'residential landscaping',
  'commercial landscaping',
  'grounds maintenance company',

  // Install & hardscape
  'hardscape contractor',
  'paver patio installer',
  'retaining wall contractor',
  'outdoor living contractor',
  'sod installation lawn',

  // Irrigation & water
  'lawn irrigation company',
  'sprinkler system installer',
  'irrigation repair service',

  // Trees & arbor
  'tree service landscaping',
  'arborist tree care',
  'stump grinding service',

  // Seasonal & specialty
  'snow removal landscaping',
  'mulch delivery landscaping',
  'fertilization weed control lawn',
  'landscape lighting installer',

  // Property / HOA
  'property maintenance landscaping',
  'HOA landscaping maintenance',
];

export function getExpandedQueryList(userQuery) {
  const primary = (userQuery || 'landscaping').trim();
  const fromEnv = (process.env.SCRAPE_EXTRA_QUERIES || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  return [...new Set([primary, ...EXPANDED_SCRAPE_QUERIES, ...fromEnv])];
}

export const EXPANDED_QUERY_COUNT = EXPANDED_SCRAPE_QUERIES.length;
