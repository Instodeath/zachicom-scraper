import db from '../db.js';
import { explainLeadScore } from './leadScore.js';

function esc(s) {
  if (s == null || s === '') return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(n) {
  if (n == null || n === '') return '—';
  return `$${Number(n).toLocaleString()}`;
}

function fmtDate(iso) {
  if (!iso) return new Date().toLocaleDateString('en-US', { dateStyle: 'long' });
  try {
    return new Date(iso).toLocaleDateString('en-US', { dateStyle: 'long', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export function buildExportRows(query = {}) {
  let sql = 'SELECT * FROM leads WHERE 1=1';
  const params = [];
  if (query.noRival === '1') {
    sql += ` AND (rival_automation IS NULL OR rival_automation = '')
      AND (rival_manual_override IS NULL OR rival_manual_override != 1)`;
  }
  if (query.hasPhone === '1') {
    sql += ` AND phone IS NOT NULL AND phone != ""`;
  }
  if (query.state) {
    sql += ' AND UPPER(TRIM(state)) = UPPER(TRIM(?))';
    params.push(query.state);
  }
  sql += ' ORDER BY lead_score DESC NULLS LAST, company_name ASC';
  return db.prepare(sql).all(...params);
}

function enrichWithRivals(leads) {
  const rivalStmt = db.prepare(`
    SELECT r.automation_product, r.website_url, r.pricing_notes, lrl.confidence, lrl.notes as link_notes
    FROM lead_rival_links lrl
    JOIN rivals r ON r.id = lrl.rival_id
    WHERE lrl.lead_id = ?
  `);
  return leads.map((lead) => ({
    ...lead,
    linkedRivals: rivalStmt.all(lead.id),
    scoreExplanation: explainLeadScore(lead),
  }));
}

function computeSummary(leads) {
  const withPhone = leads.filter((l) => l.phone).length;
  const withRival = leads.filter(
    (l) => l.rival_automation || l.rival_manual_override === 1
  ).length;
  const scores = leads.map((l) => Number(l.lead_score) || 0).filter(Boolean);
  const avgScore = scores.length
    ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
    : 0;
  const totalProfit = leads.reduce(
    (s, l) => s + (Number(l.monthly_profit_estimate) || 0),
    0
  );
  const byState = {};
  for (const l of leads) {
    const st = (l.state || 'Unknown').trim() || 'Unknown';
    byState[st] = (byState[st] || 0) + 1;
  }
  const topStates = Object.entries(byState)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  return { withPhone, withRival, avgScore, totalProfit, topStates };
}

function scoreBadge(score) {
  const n = Number(score) || 0;
  let bg = '#e8edf5';
  let color = '#1a2332';
  if (n >= 75) {
    bg = '#d4f5e4';
    color = '#157a4a';
  } else if (n >= 50) {
    bg = '#e3f0ff';
    color = '#2563eb';
  }
  return `<span style="display:inline-block;padding:2px 10px;border-radius:12px;font-weight:700;background:${bg};color:${color};">${n || '—'}</span>`;
}

function detailRow(label, value, link) {
  if (value == null || value === '') return '';
  const val = link
    ? `<a href="${esc(link)}" style="color:#157a4a;">${esc(value)}</a>`
    : esc(value);
  return `<tr>
    <td style="padding:6px 12px;font-weight:600;color:#5a6a7e;width:32%;vertical-align:top;border-bottom:1px solid #eef1f6;">${esc(label)}</td>
    <td style="padding:6px 12px;color:#1a2332;border-bottom:1px solid #eef1f6;">${val}</td>
  </tr>`;
}

function companyProfile(lead, index) {
  const location = [lead.city, lead.state, lead.zip].filter(Boolean).join(', ');
  const rivals =
    lead.linkedRivals?.length > 0
      ? lead.linkedRivals
          .map(
            (r) =>
              `${r.automation_product}${r.confidence ? ` (${r.confidence})` : ''}${r.website_url ? ` — ${r.website_url}` : ''}`
          )
          .join('; ')
      : lead.rival_automation || 'None detected';

  const topFactors = (lead.scoreExplanation?.factors || [])
    .filter((f) => f.points > 0)
    .slice(0, 4)
    .map((f) => `${f.label}: +${f.points} — ${f.reason}`)
    .join('<br/>');

  return `
  <div style="page-break-inside:avoid;margin-bottom:28px;border:1px solid #d8dee8;border-radius:8px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#157a4a 0%,#1d9d5f 100%);color:#fff;padding:14px 18px;">
      <table width="100%" cellpadding="0" cellspacing="0" style="border:none;">
        <tr>
          <td style="color:#fff;font-size:18px;font-weight:700;border:none;">${index}. ${esc(lead.company_name)}</td>
          <td style="text-align:right;border:none;width:80px;">${scoreBadge(lead.lead_score)}</td>
        </tr>
      </table>
      ${location ? `<div style="font-size:12px;opacity:0.9;margin-top:4px;">${esc(location)}</div>` : ''}
    </div>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;">
      ${detailRow('Phone', lead.phone, lead.phone ? `tel:${lead.phone}` : null)}
      ${detailRow('Owner', lead.owner_name)}
      ${detailRow('Email', lead.owner_email, lead.owner_email ? `mailto:${lead.owner_email}` : null)}
      ${detailRow('Address', lead.address_full)}
      ${detailRow('Website', lead.website_url, lead.website_url)}
      ${detailRow('Google rating', lead.google_rating != null ? `★ ${lead.google_rating} (${lead.google_review_count || 0} reviews)` : null)}
      ${detailRow('Est. crews', lead.crew_count_estimate != null ? `~${lead.crew_count_estimate} (${lead.crew_count_confidence || 'estimate'})` : null)}
      ${detailRow('Est. employees', lead.employee_count_estimate != null ? `~${lead.employee_count_estimate}` : null)}
      ${detailRow('Crew type', lead.crew_type?.replace(/_/g, ' '))}
      ${detailRow('Focus', lead.focus_type)}
      ${detailRow('Services', lead.services)}
      ${detailRow('Est. monthly revenue', fmtMoney(lead.monthly_revenue_estimate))}
      ${detailRow('Est. monthly profit', fmtMoney(lead.monthly_profit_estimate))}
      ${detailRow('Current software', lead.current_software)}
      ${detailRow('Competitor software', rivals)}
      ${detailRow('Sales status', lead.sales_status || 'new')}
      ${detailRow('Notes', lead.notes)}
      ${topFactors ? `<tr><td colspan="2" style="padding:10px 12px;background:#f4f9f6;font-size:12px;color:#157a4a;"><strong>Why this score:</strong><br/>${topFactors}</td></tr>` : ''}
    </table>
  </div>`;
}

/**
 * Rich HTML report — upload to Google Drive → Open with Google Docs, or use Drive API.
 */
export function buildLeadsReportHtml(leads, options = {}) {
  const enriched = enrichWithRivals(leads);
  const summary = computeSummary(enriched);
  const title = options.title || 'GreenLead — Landscaping Companies Report';
  const subtitle = options.subtitle || 'Sales intelligence export';
  const generated = fmtDate(new Date().toISOString());

  const summaryCards = `
  <table width="100%" cellpadding="0" cellspacing="8" style="margin:20px 0;">
    <tr>
      <td width="25%" style="background:#f4f9f6;border:1px solid #d8dee8;border-radius:8px;padding:16px;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:#157a4a;">${enriched.length}</div>
        <div style="font-size:11px;color:#5a6a7e;text-transform:uppercase;letter-spacing:0.05em;">Companies</div>
      </td>
      <td width="25%" style="background:#f4f9f6;border:1px solid #d8dee8;border-radius:8px;padding:16px;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:#157a4a;">${summary.avgScore}</div>
        <div style="font-size:11px;color:#5a6a7e;text-transform:uppercase;">Avg. score</div>
      </td>
      <td width="25%" style="background:#f4f9f6;border:1px solid #d8dee8;border-radius:8px;padding:16px;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:#157a4a;">${summary.withPhone}</div>
        <div style="font-size:11px;color:#5a6a7e;text-transform:uppercase;">With phone</div>
      </td>
      <td width="25%" style="background:#f4f9f6;border:1px solid #d8dee8;border-radius:8px;padding:16px;text-align:center;">
        <div style="font-size:28px;font-weight:700;color:#2563eb;">${fmtMoney(summary.totalProfit)}</div>
        <div style="font-size:11px;color:#5a6a7e;text-transform:uppercase;">Est. profit / mo</div>
      </td>
    </tr>
  </table>`;

  const stateBreakdown =
    summary.topStates.length > 0
      ? `<p style="font-size:13px;color:#5a6a7e;"><strong>Top states:</strong> ${summary.topStates.map(([s, n]) => `${esc(s)} (${n})`).join(' · ')}</p>`
      : '';

  const masterRows = enriched
    .map(
      (l, i) => `<tr style="background:${i % 2 ? '#fafbfc' : '#fff'};">
      <td style="padding:8px 10px;border:1px solid #d8dee8;text-align:center;">${scoreBadge(l.lead_score)}</td>
      <td style="padding:8px 10px;border:1px solid #d8dee8;font-weight:600;">${esc(l.company_name)}</td>
      <td style="padding:8px 10px;border:1px solid #d8dee8;">${esc(l.city)}</td>
      <td style="padding:8px 10px;border:1px solid #d8dee8;">${esc(l.state)}</td>
      <td style="padding:8px 10px;border:1px solid #d8dee8;">${esc(l.phone) || '—'}</td>
      <td style="padding:8px 10px;border:1px solid #d8dee8;">${l.crew_count_estimate != null ? `~${l.crew_count_estimate}` : '—'}</td>
      <td style="padding:8px 10px;border:1px solid #d8dee8;">${fmtMoney(l.monthly_profit_estimate)}</td>
      <td style="padding:8px 10px;border:1px solid #d8dee8;font-size:12px;">${esc(l.rival_automation || (l.linkedRivals?.[0]?.automation_product)) || '—'}</td>
    </tr>`
    )
    .join('');

  const profiles = enriched.map((l, i) => companyProfile(l, i + 1)).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="generator" content="GreenLead"/>
  <title>${esc(title)}</title>
</head>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1a2332;max-width:900px;margin:0 auto;padding:32px 24px;background:#fff;">

  <div style="border-bottom:4px solid #1d9d5f;padding-bottom:20px;margin-bottom:8px;">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td>
        <div style="font-size:11px;font-weight:700;color:#1d9d5f;text-transform:uppercase;letter-spacing:0.12em;">GreenLead</div>
        <h1 style="margin:8px 0 4px;font-size:28px;font-weight:700;color:#1a2332;">${esc(title)}</h1>
        <p style="margin:0;color:#5a6a7e;font-size:15px;">${esc(subtitle)}</p>
      </td>
      <td style="text-align:right;vertical-align:bottom;font-size:12px;color:#5a6a7e;">
        Generated<br/><strong style="color:#1a2332;">${esc(generated)}</strong>
      </td>
    </tr>
  </table>
  </div>

  ${summaryCards}
  ${stateBreakdown}
  <p style="font-size:12px;color:#8b9bb4;">Estimates are for sales prioritization only — not financial advice. ${summary.withRival} companies flagged with competitor software.</p>

  <h2 style="font-size:18px;color:#157a4a;border-bottom:2px solid #d8dee8;padding-bottom:8px;margin-top:32px;">Master list</h2>
  <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;margin-bottom:32px;">
    <thead>
      <tr style="background:#157a4a;color:#fff;">
        <th style="padding:10px;border:1px solid #157a4a;">Score</th>
        <th style="padding:10px;border:1px solid #157a4a;text-align:left;">Company</th>
        <th style="padding:10px;border:1px solid #157a4a;">City</th>
        <th style="padding:10px;border:1px solid #157a4a;">State</th>
        <th style="padding:10px;border:1px solid #157a4a;">Phone</th>
        <th style="padding:10px;border:1px solid #157a4a;">Crews</th>
        <th style="padding:10px;border:1px solid #157a4a;">Profit/mo</th>
        <th style="padding:10px;border:1px solid #157a4a;">Rival SW</th>
      </tr>
    </thead>
    <tbody>${masterRows}</tbody>
  </table>

  <h2 style="font-size:18px;color:#157a4a;border-bottom:2px solid #d8dee8;padding-bottom:8px;margin-top:40px;page-break-before:always;">Company profiles</h2>
  <p style="color:#5a6a7e;font-size:13px;margin-bottom:24px;">Detailed breakdown for each lead — contact info, estimates, software, and scoring rationale.</p>
  ${profiles}

  <div style="margin-top:40px;padding-top:16px;border-top:1px solid #d8dee8;font-size:11px;color:#8b9bb4;text-align:center;">
    Exported from GreenLead · ${esc(generated)} · ${enriched.length} companies
  </div>
</body>
</html>`;
}

export function getReportFilename() {
  const d = new Date().toISOString().slice(0, 10);
  return `GreenLead-Companies-Report-${d}.html`;
}
