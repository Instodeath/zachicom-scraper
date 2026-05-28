import { rateLimitedFetch } from './rateLimit.js';

export async function geocodeAddress(address) {
  if (!address) return null;
  try {
    const q = encodeURIComponent(address);
    const res = await rateLimitedFetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`,
      { headers: { 'User-Agent': 'GreenLead/1.0 (local sales tool)' } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data[0]) return null;
    return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
  } catch {
    return null;
  }
}
