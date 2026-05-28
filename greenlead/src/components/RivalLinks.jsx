function LinkRow({ label, url }) {
  if (!url) return null;
  const href = url.startsWith('http') ? url : `https://${url}`;
  const display = href.replace(/^https?:\/\//, '').slice(0, 48);
  return (
    <p style={{ fontSize: '0.8rem', margin: '0.25rem 0' }}>
      <span style={{ color: 'var(--muted)' }}>{label}: </span>
      <a href={href} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)', wordBreak: 'break-all' }}>
        {display}{display.length >= 48 ? '…' : ''}
      </a>
    </p>
  );
}

export default function RivalLinks({ rival }) {
  return (
    <div className="rival-links">
      <LinkRow label="Rival product site" url={rival.vendor_website || rival.website_url} />
      <LinkRow label="Found on lead website" url={rival.detected_on_url} />
      {rival.link_notes && !rival.detected_on_url && (
        <p style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '0.25rem' }}>{rival.link_notes}</p>
      )}
    </div>
  );
}
