import JobProgress from './JobProgress';
import LiveJobFeed from './LiveJobFeed';

export default function LiveScrapeTab({
  progressJob,
  activeJob,
  jobIsLive,
  leads,
  rivals,
  leadsWithRivals,
  onOpenLead,
  onGoScrape,
}) {
  return (
    <div className="live-scrape-page">
      <JobProgress
        job={progressJob}
        liveCounts={
          jobIsLive ? { leads: leads.length, withRivals: leadsWithRivals } : null
        }
      />

      {jobIsLive ? (
        <LiveJobFeed
          job={activeJob}
          leads={leads}
          rivals={rivals}
          onSelectLead={onOpenLead}
        />
      ) : (
        <div className="card live-scrape-idle">
          <h2>No job running</h2>
          <p style={{ color: 'var(--muted)', margin: '0.5rem 0 1rem', maxWidth: '520px' }}>
            Start a search on <strong>Search &amp; Scrape</strong>. While a job runs, this tab shows the
            progress bar and leads as they are saved — no need to wait for the bar to finish.
          </p>
          {activeJob && !jobIsLive && (
            <p className="alert alert-info" style={{ marginBottom: '1rem' }}>
              Last job: <strong>{activeJob.type?.replace(/_/g, ' ')}</strong> —{' '}
              <span className={`badge ${activeJob.status === 'completed' ? 'badge-green' : 'badge-warn'}`}>
                {activeJob.status}
              </span>
              {activeJob.message && <> · {activeJob.message}</>}
            </p>
          )}
          <button type="button" className="btn btn-primary" onClick={onGoScrape}>
            Go to Search &amp; Scrape
          </button>
        </div>
      )}
    </div>
  );
}
