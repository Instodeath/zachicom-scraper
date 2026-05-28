import { useEffect, useState } from 'react';
import { api } from '../api';

export default function DocsExport({ filters = {}, compact = false }) {
  const [googleConnected, setGoogleConnected] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.health().then((h) => setGoogleConnected(Boolean(h.googleDocsExport))).catch(() => {});
  }, []);

  async function createInDrive() {
    setBusy('create');
    setMsg('');
    try {
      const result = await api.createGoogleDoc(filters);
      setMsg(
        <>
          Created <strong>{result.leadCount}</strong> companies in Google Docs.{' '}
          <a href={result.url} target="_blank" rel="noreferrer">
            Open document
          </a>
        </>
      );
      window.open(result.url, '_blank');
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className={compact ? '' : 'card'}>
      {!compact && <h2>Export to Google Docs</h2>}
      <p style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: compact ? 0 : undefined }}>
        Professional report with summary stats, master table, and a detailed profile for every company.
      </p>
      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!!busy}
          onClick={() => api.exportGoogleDocs(filters)}
        >
          Download report (HTML)
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={!!busy}
          onClick={() => api.previewGoogleDocs(filters)}
        >
          Preview
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={!!busy || !googleConnected}
          title={
            googleConnected
              ? 'Creates a formatted Google Doc in your Drive'
              : 'Run npm run setup:google-docs first'
          }
          onClick={createInDrive}
        >
          {busy === 'create' ? 'Creating…' : 'Create Google Doc'}
        </button>
      </div>
      {!googleConnected && (
        <p style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '0.5rem' }}>
          <strong>Create Google Doc</strong> needs one-time setup: add OAuth keys to <code>.env</code>, then run{' '}
          <code>npm run setup:google-docs</code>. Or download HTML → upload to Google Drive → Open with Google Docs.
        </p>
      )}
      {msg && (
        <div className="alert alert-info" style={{ marginTop: '0.75rem' }}>
          {msg}
        </div>
      )}
      {!compact && (
        <ol style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.75rem', paddingLeft: '1.25rem' }}>
          <li>
            <strong>Download HTML</strong> → go to{' '}
            <a href="https://drive.google.com" target="_blank" rel="noreferrer">
              Google Drive
            </a>{' '}
            → New → File upload → open file → Open with Google Docs
          </li>
          <li>
            <strong>Create Google Doc</strong> (after setup) — saves directly to your Drive with formatting
          </li>
        </ol>
      )}
    </div>
  );
}
