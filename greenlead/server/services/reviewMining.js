const KEYWORDS = [
  'jobber', 'lmn', 'aspire', 'service autopilot', 'singleops', 'arborgold',
  'housecall pro', 'servicetitan', 'yardbook', 'scheduling software',
  'billing software', 'app', 'online booking',
];

export function mineReviewMentions(reviews) {
  if (!reviews) return null;
  const text = Array.isArray(reviews)
    ? reviews.map((r) => (typeof r === 'string' ? r : r.text?.text || r.text || '')).join(' ')
    : String(reviews);
  const t = text.toLowerCase();
  const hits = KEYWORDS.filter((k) => t.includes(k));
  return hits.length ? hits.join(', ') : null;
}
