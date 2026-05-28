export default function ScoreBreakdown({ explanation }) {
  if (!explanation?.factors?.length) return null;

  return (
    <div className="score-breakdown">
      <h3 style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
        Why score {explanation.score}?
      </h3>
      <p style={{ fontSize: '0.85rem', color: 'var(--text)', marginBottom: '0.75rem' }}>{explanation.summary}</p>
      <ul className="score-factors">
        {explanation.factors.map((f) => (
          <li key={f.key}>
            <div className="score-factor-head">
              <span>{f.label}</span>
              <span className="mono">+{f.points}{f.max ? ` / ${f.max}` : ''}</span>
            </div>
            <div className="score-factor-bar">
              <div
                className="score-factor-fill"
                style={{ width: `${f.max ? (f.points / f.max) * 100 : 0}%` }}
              />
            </div>
            <p className="score-factor-reason">{f.reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
