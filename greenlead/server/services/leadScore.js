/** Sales priority score 0–100 (higher = better prospect). */

function hasRivalSoftware(lead) {
  return (
    lead.rival_manual_override === 1 ||
    (lead.rival_manual_override !== 0 && Boolean(lead.rival_automation))
  );
}

export function explainLeadScore(lead) {
  const factors = [];
  let total = 0;

  const profit = Number(lead.monthly_profit_estimate) || 0;
  let pts = 0;
  let profitReason = 'No profit estimate available';
  if (profit >= 50000) {
    pts = 25;
    profitReason = `High estimated profit (${fmt(profit)}/mo) — strong budget for software`;
  } else if (profit >= 25000) {
    pts = 18;
    profitReason = `Solid estimated profit (${fmt(profit)}/mo)`;
  } else if (profit >= 10000) {
    pts = 12;
    profitReason = `Moderate estimated profit (${fmt(profit)}/mo)`;
  } else if (profit > 0) {
    pts = 6;
    profitReason = `Small estimated profit (${fmt(profit)}/mo)`;
  }
  factors.push({ key: 'profit', label: 'Estimated monthly profit', points: pts, max: 25, reason: profitReason });
  total += pts;

  const reviews = Number(lead.google_review_count) || 0;
  const rating = Number(lead.google_rating) || 0;
  let reviewPts = 0;
  let reviewReason = 'Few or no Google reviews';
  if (reviews >= 50) {
    reviewPts = 15;
    reviewReason = `${reviews} reviews — established, active business`;
  } else if (reviews >= 15) {
    reviewPts = 10;
    reviewReason = `${reviews} reviews — decent market presence`;
  } else if (reviews >= 5) {
    reviewPts = 5;
    reviewReason = `${reviews} reviews — some traction`;
  }
  factors.push({ key: 'reviews', label: 'Google review volume', points: reviewPts, max: 15, reason: reviewReason });
  total += reviewPts;

  let ratingPts = 0;
  let ratingReason = 'No Google rating';
  if (rating >= 4.5) {
    ratingPts = 8;
    ratingReason = `★ ${rating} — well-rated, likely stable ops`;
  } else if (rating >= 4) {
    ratingPts = 5;
    ratingReason = `★ ${rating} — good reputation`;
  } else if (rating > 0) {
    ratingReason = `★ ${rating} — lower rating (may be open to change if using rival software)`;
  }
  factors.push({ key: 'rating', label: 'Google star rating', points: ratingPts, max: 8, reason: ratingReason });
  total += ratingPts;

  const focus = lead.focus_type || 'unknown';
  let focusPts = 0;
  let focusReason = 'Focus unknown (residential vs commercial)';
  if (focus === 'commercial' || focus === 'both') {
    focusPts = 12;
    focusReason =
      focus === 'both'
        ? 'Residential + commercial — larger ops, higher software need'
        : 'Commercial focus — typically higher contract value';
  } else if (focus === 'residential') {
    focusPts = 6;
    focusReason = 'Residential focus — good fit for lawn/landscape automation';
  }
  factors.push({ key: 'focus', label: 'Market focus', points: focusPts, max: 12, reason: focusReason });
  total += focusPts;

  const hasRival = hasRivalSoftware(lead);
  let rivalPts = hasRival ? 5 : 15;
  let rivalReason = hasRival
    ? `Uses competitor software (${lead.rival_automation || 'flagged'}) — switch opportunity, but harder sale`
    : 'No rival software detected — greenfield prospect';
  if (lead.rival_manual_override === 1) {
    rivalReason = 'Marked manually as using a rival';
  } else if (lead.rival_manual_override === 0) {
    rivalPts = 15;
    rivalReason = 'Marked manually as NOT using a rival';
  }
  factors.push({ key: 'rival', label: 'Competitor software', points: rivalPts, max: 15, reason: rivalReason });
  total += rivalPts;

  let phonePts = 0;
  const phoneReason = lead.phone
    ? `Phone on file (${lead.phone}) — callable lead`
    : 'No phone — harder to reach';
  if (lead.phone) phonePts = 8;
  factors.push({ key: 'phone', label: 'Phone number', points: phonePts, max: 8, reason: phoneReason });
  total += phonePts;

  let emailPts = 0;
  const emailReason = lead.owner_email
    ? `Owner email found (${lead.owner_email})`
    : 'No owner email found on website';
  if (lead.owner_email) emailPts = 7;
  factors.push({ key: 'email', label: 'Owner email', points: emailPts, max: 7, reason: emailReason });
  total += emailPts;

  let crewPts = 0;
  const crews = Number(lead.crew_count_estimate) || 0;
  const employees = Number(lead.employee_count_estimate) || 0;
  let crewReason = 'Crew count unknown';
  if (crews >= 4) {
    crewPts = 10;
    crewReason = `~${crews} crews estimated — large operation, strong automation fit`;
  } else if (crews >= 2) {
    crewPts = 8;
    crewReason = `~${crews} crews estimated — multi-crew shop`;
  } else if (crews === 1) {
    crewPts = 4;
    crewReason = employees
      ? `~1 crew (~${employees} employees) — smaller shop`
      : '~1 crew estimated — owner-operator or single crew';
  } else if (lead.crew_type === 'multi_crew') {
    crewPts = 7;
    crewReason = 'Multi-crew signals (no numeric estimate yet)';
  } else if (lead.crew_type === 'single_crew') {
    crewPts = 2;
    crewReason = 'Single-crew signals';
  }
  factors.push({ key: 'crew', label: 'Estimated crews', points: crewPts, max: 10, reason: crewReason });
  total += crewPts;

  const score = Math.min(100, Math.round(total));
  const summary =
    score >= 75
      ? 'Hot lead — strong size, contact info, and fit.'
      : score >= 50
        ? 'Warm lead — worth outreach; some gaps in data or fit.'
        : 'Cool lead — prioritize after higher-scored prospects.';

  return { score, factors, summary, maxPossible: 100 };
}

export function computeLeadScore(lead) {
  return explainLeadScore(lead).score;
}

export function isSwitchOpportunity(lead) {
  return hasRivalSoftware(lead) && Number(lead.google_rating || 5) <= 3;
}

function fmt(n) {
  return `$${Number(n).toLocaleString()}`;
}
