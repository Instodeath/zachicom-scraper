const BASE = '';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || res.statusText);
  return data;
}

export const api = {
  health: () => request('/api/health'),
  getActiveJob: () => request('/api/jobs/active'),
  getJob: (id) => request(`/api/jobs/${id}`),
  cancelJob: (id) => request(`/api/jobs/${id}/cancel`, { method: 'POST' }),
  getLeads: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/api/leads${q ? `?${q}` : ''}`);
  },
  getMapLeads: () => request('/api/leads/map'),
  getLead: (id) => request(`/api/leads/${id}`),
  updateLead: (id, body) => request(`/api/leads/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteLead: (id) => request(`/api/leads/${id}`, { method: 'DELETE' }),
  getScrapeRegions: () => request('/api/scrape/regions'),
  scrape: (query, location, autoRivalScan, expandQueries = true, maxPages, states = [], skipExisting = true) =>
    request('/api/scrape', {
      method: 'POST',
      body: JSON.stringify({
        query,
        location,
        autoRivalScan,
        expandQueries,
        maxPages,
        states,
        skipExisting,
      }),
    }),
  stateScrape: (states, query, options = {}) =>
    request('/api/states/scrape', {
      method: 'POST',
      body: JSON.stringify({
        states,
        regions: options.regions,
        query,
        location: options.location || '',
        autoRivalScan: options.autoRivalScan ?? true,
        expandQueries: options.expandQueries ?? true,
        maxPages: options.maxPages,
        alsoRunLocation: options.alsoRunLocation ?? false,
        useAutoZips: options.useAutoZips ?? false,
        zipCount: options.zipCount ?? 8,
        skipExisting: options.skipExisting ?? true,
      }),
    }),
  sampleZips: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/api/scrape/sample-zips${q ? `?${q}` : ''}`);
  },
  territoryScrape: (zips, query, options = {}) =>
    request('/api/territory/scrape', {
      method: 'POST',
      body: JSON.stringify({
        zips: zips || [],
        query,
        autoRivalScan: options.autoRivalScan ?? true,
        expandQueries: options.expandQueries ?? true,
        maxPages: options.maxPages,
        autoZips: options.autoZips ?? false,
        zipCount: options.zipCount ?? 10,
        states: options.states,
        regions: options.regions,
        location: options.location,
        city: options.city,
        stateCode: options.stateCode,
        skipExisting: options.skipExisting ?? true,
      }),
    }),
  rescrape: (id) => request(`/api/leads/${id}/rescrape`, { method: 'POST' }),
  refreshGoogle: (id) => request(`/api/leads/${id}/refresh-google`, { method: 'POST' }),
  scanAllRivals: (opts = {}) =>
    request('/api/rivals/scan-all', { method: 'POST', body: JSON.stringify(opts) }),
  scanLeadRivals: (id) => request(`/api/leads/${id}/scan-rivals`, { method: 'POST' }),
  dedupe: () => request('/api/leads/dedupe', { method: 'POST' }),
  recalcEstimates: () => request('/api/leads/recalc-estimates', { method: 'POST' }),
  importLeads: (names, location) =>
    request('/api/leads/import', { method: 'POST', body: JSON.stringify({ names, location }) }),
  refreshPricing: () => request('/api/rivals/refresh-pricing', { method: 'POST' }),
  getJobs: () => request('/api/scrape-jobs'),
  exportCsv: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    window.open(`/api/export/leads.csv${q ? `?${q}` : ''}`, '_blank');
  },
  exportOutreach: (params = {}) => {
    const q = new URLSearchParams({ noRival: '1', hasPhone: '1', ...params }).toString();
    window.open(`/api/export/outreach.csv?${q}`, '_blank');
  },
  exportHubspot: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    window.open(`/api/export/hubspot.csv${q ? `?${q}` : ''}`, '_blank');
  },
  exportGoogleDocs: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    window.open(`/api/export/google-docs${q ? `?${q}` : ''}`, '_blank');
  },
  previewGoogleDocs: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    window.open(`/api/export/google-docs/preview${q ? `?${q}` : ''}`, '_blank');
  },
  createGoogleDoc: (filters = {}, body = {}) =>
    request(`/api/export/google-docs/create?${new URLSearchParams(filters)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getRivals: () => request('/api/rivals'),
  getRivalsSummary: () => request('/api/rivals/summary'),
  getBattlecard: (product) => request(`/api/rivals/battlecard/${encodeURIComponent(product)}`),
};
