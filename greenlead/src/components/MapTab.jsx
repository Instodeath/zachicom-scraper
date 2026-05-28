import { useEffect, useState } from 'react';
import { api } from '../api';

export default function MapTab({ leads }) {
  const [points, setPoints] = useState([]);

  useEffect(() => {
    api.getMapLeads().then(setPoints).catch(() => setPoints([]));
  }, [leads.length]);

  useEffect(() => {
    if (!points.length) return;
    const el = document.getElementById('lead-map');
    if (!el || !window.L) return;

    const map = window.L.map(el).setView([points[0].latitude, points[0].longitude], 10);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
    }).addTo(map);

    for (const p of points) {
      window.L.marker([p.latitude, p.longitude])
        .addTo(map)
        .bindPopup(
          `<strong>${p.company_name}</strong><br/>Score: ${p.lead_score ?? '—'}<br/>${p.phone || ''}`
        );
    }
    return () => map.remove();
  }, [points]);

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Map</h1>
          <p>{points.length} leads with coordinates. Run a scrape to geocode new addresses.</p>
        </div>
      </header>
      {points.length === 0 ? (
        <div className="empty">No map pins yet — addresses are geocoded after scraping (may take a minute).</div>
      ) : (
        <div id="lead-map" className="map-container" />
      )}
    </>
  );
}
