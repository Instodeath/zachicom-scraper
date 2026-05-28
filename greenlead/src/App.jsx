import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from './api';
import LeadsTab from './components/LeadsTab';
import RivalsTab from './components/RivalsTab';
import ScrapeTab from './components/ScrapeTab';
import LiveScrapeTab from './components/LiveScrapeTab';
import MapTab from './components/MapTab';
import SettingsTab from './components/SettingsTab';
import AppHeader from './components/AppHeader';
import { useJobPoller } from './hooks/useJobPoller.js';

const TABS = [
  { id: 'scrape', label: 'Search & Scrape', icon: '◎' },
  { id: 'live', label: 'Live Run', icon: '◉' },
  { id: 'leads', label: 'All Leads', icon: '▦' },
  { id: 'rivals', label: 'Rivals', icon: '⚔' },
  { id: 'map', label: 'Map', icon: '⌖' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
];

const TAB_SUBTITLES = {
  scrape: 'Search by city & state — e.g. Novi, MI or whole Michigan',
  live: 'Progress bar and leads streaming in as the job runs',
  leads: 'Finished pipeline — filters, detail, export & outreach',
  rivals: 'Competitor software & battlecards',
  map: 'Geographic view of your pipeline',
  settings: 'API keys, health & configuration',
};

export default function App() {
  const [tab, setTab] = useState('scrape');
  const [health, setHealth] = useState(null);
  const [leads, setLeads] = useState([]);
  const [rivals, setRivals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeJob, setActiveJob] = useState(null);
  const lastJobMsgRef = useRef('');
  const lastLiveRefreshRef = useRef(0);
  const lastJobIdRef = useRef(null);

  useEffect(() => {
    const t = localStorage.getItem('theme');
    if (t) document.documentElement.dataset.theme = t;
  }, []);

  const refreshAll = useCallback(async (opts = {}) => {
    const sort = opts.live ? 'recent' : 'score';
    const [l, r] = await Promise.all([api.getLeads({ sort }), api.getRivals()]);
    setLeads(l);
    setRivals(r);
  }, []);

  const handleJobDone = useCallback(() => {
    lastJobMsgRef.current = '';
    lastJobIdRef.current = null;
    refreshAll();
    setTab('leads');
  }, [refreshAll]);

  const handleJobProgress = useCallback(
    (job) => {
      setActiveJob(job);
      if (!job || !['queued', 'running'].includes(job.status)) return;
      if (job.id !== lastJobIdRef.current) {
        lastJobIdRef.current = job.id;
        lastJobMsgRef.current = '';
        setTab('live');
        refreshAll({ live: true });
        return;
      }
      const msg = job.message || '';
      const msgChanged = msg !== lastJobMsgRef.current;
      const now = Date.now();
      if (msgChanged || now - lastLiveRefreshRef.current >= 2000) {
        lastJobMsgRef.current = msg;
        lastLiveRefreshRef.current = now;
        refreshAll({ live: true });
      }
    },
    [refreshAll]
  );

  const progressJob = useJobPoller({
    onProgress: handleJobProgress,
    onDone: handleJobDone,
  });

  const jobIsLive = activeJob && ['queued', 'running'].includes(activeJob.status);
  const leadsWithRivals = leads.filter(
    (l) => l.rival_automation || l.rival_manual_override === 1
  ).length;

  useEffect(() => {
    api.health()
      .then(setHealth)
      .then(refreshAll)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [refreshAll]);

  useEffect(() => {
    if (jobIsLive) return undefined;
    if (tab !== 'leads') return undefined;
    const t = setInterval(() => refreshAll(), 8000);
    return () => clearInterval(t);
  }, [tab, refreshAll, jobIsLive]);

  function handleJobStarted() {
    setTab('live');
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="logo">
          <span className="logo-mark">GL</span>
          <div>
            GreenLead
            <span>Landscaping B2B intelligence</span>
          </div>
        </div>
        <nav className="nav">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? 'active' : ''}
              onClick={() => setTab(t.id)}
            >
              <span className="nav-icon">{t.icon}</span>
              {t.label}
              {t.id === 'live' && jobIsLive && (
                <span className="nav-badge nav-badge-live">LIVE</span>
              )}
              {t.id === 'leads' && leads.length > 0 && (
                <span className="nav-badge">{leads.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="health-row">
            <span className={`status-dot ${health?.googleApiConfigured ? 'ok' : 'warn'}`} />
            Google Places
          </div>
          <div className="health-row">
            <span className={`status-dot ${health?.scrapegraph?.mode === 'cheerio' ? 'ok' : 'warn'}`} />
            Enrichment: {health?.scrapegraph?.websiteScraper || 'cheerio'}
          </div>
        </div>
      </aside>

      <div className="main-column">
        <AppHeader
          leads={leads}
          isLive={jobIsLive}
          hideStats={tab === 'leads'}
          title={TABS.find((t) => t.id === tab)?.label}
          subtitle={TAB_SUBTITLES[tab]}
        />

        <main className="main">
          {loading ? (
            <div className="loading-screen">
              <span className="loading-spinner" />
              <p>Loading GreenLead…</p>
            </div>
          ) : (
            <>
              {!health?.googleApiConfigured && (
                <div className="alert alert-warn banner-alert">
                  Add <code className="mono">GOOGLE_PLACES_API_KEY</code> to{' '}
                  <code className="mono">.env</code> — required for Google discovery (like{' '}
                  <a
                    href="https://github.com/RemiZacharias/zachicom-scraper"
                    target="_blank"
                    rel="noreferrer"
                  >
                    zachicom-scraper
                  </a>
                  )
                </div>
              )}
              {tab === 'scrape' && (
                <ScrapeTab
                  onRefresh={refreshAll}
                  leadCount={leads.length}
                  onJobStarted={handleJobStarted}
                />
              )}
              {tab === 'live' && (
                <LiveScrapeTab
                  progressJob={progressJob}
                  activeJob={activeJob}
                  jobIsLive={jobIsLive}
                  leads={leads}
                  rivals={rivals}
                  leadsWithRivals={leadsWithRivals}
                  onOpenLead={() => setTab('leads')}
                  onGoScrape={() => setTab('scrape')}
                />
              )}
              {tab === 'leads' && <LeadsTab leads={leads} onRefresh={refreshAll} />}
              {tab === 'rivals' && <RivalsTab leads={leads} rivals={rivals} onRefresh={refreshAll} />}
              {tab === 'map' && <MapTab leads={leads} />}
              {tab === 'settings' && <SettingsTab health={health} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
