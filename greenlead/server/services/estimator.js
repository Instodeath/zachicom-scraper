/** Heuristic estimates — not financial advice; for sales prioritization only. */

const SOFTWARE_PATTERNS = [
  { name: 'Jobber', pattern: /jobber/i },
  { name: 'Service Autopilot', pattern: /service\s*autopilot|serviceautopilot/i },
  { name: 'Aspire', pattern: /aspire\s*(landscape|software)?/i },
  { name: 'LMN', pattern: /\blmn\b|landscape\s*management\s*network/i },
  { name: 'SingleOps', pattern: /singleops/i },
  { name: 'Arborgold', pattern: /arborgold/i },
  { name: 'Housecall Pro', pattern: /housecall\s*pro/i },
  { name: 'FieldPulse', pattern: /fieldpulse/i },
  { name: 'ServiceTitan', pattern: /servicetitan/i },
  { name: 'Yardbook', pattern: /yardbook/i },
  { name: 'QuickBooks', pattern: /quickbooks/i },
];

const RIVAL_SOFTWARE = [
  'Jobber', 'Service Autopilot', 'Aspire', 'LMN', 'SingleOps',
  'Arborgold', 'Housecall Pro', 'ServiceTitan', 'Yardbook',
];

export function detectSoftware(text) {
  if (!text) return [];
  const found = new Set();
  for (const { name, pattern } of SOFTWARE_PATTERNS) {
    if (pattern.test(text)) found.add(name);
  }
  return [...found];
}

const WORD_NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

/** Parse explicit crew counts from marketing copy ("4 crews", "three crews"). */
export function extractExplicitCrewCount(text) {
  if (!text) return null;
  const t = text.toLowerCase();

  const numToken = '(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)';

  const crewMatch = t.match(
    new RegExp(`${numToken}\\s*(?:[- ]?(?:man|person|member))?\\s*crews?\\b`, 'i')
  );
  if (crewMatch) {
    let n = parseInt(crewMatch[1], 10);
    if (Number.isNaN(n)) n = WORD_NUMBERS[crewMatch[1].toLowerCase()];
    if (n >= 2 && n <= 40) {
      return { count: n, source: 'explicit_crew_count', confidence: 'high' };
    }
  }

  if (/multiple\s+crews?|several\s+crews?|multi[- ]crew|multiple\s+teams?/i.test(t)) {
    return { count: 3, source: 'multi_crew_language', confidence: 'low' };
  }

  const truckMatch = t.match(/(\d{1,2})\s*(?:service\s+|landscape\s+|crew\s+)?trucks?\b/i);
  if (truckMatch) {
    const n = parseInt(truckMatch[1], 10);
    if (n >= 2 && n <= 25) {
      return { count: n, source: 'truck_count_proxy', confidence: 'medium' };
    }
  }

  const teamMatch = t.match(/team\s+of\s+(\d{1,2})\b/i);
  if (teamMatch) {
    const n = parseInt(teamMatch[1], 10);
    if (n >= 4 && n <= 80) {
      const crews = Math.max(1, Math.ceil(n / 3));
      return { count: crews, source: 'team_size', confidence: 'medium' };
    }
  }

  return null;
}

/** Estimate how many field crews (not headcount). Typical crew ≈ 3 field staff. */
export function estimateCrewCount({
  text = '',
  employeeCount = 0,
  reviewCount = 0,
  crewType = 'unknown',
  serviceCount = 0,
}) {
  const explicit = extractExplicitCrewCount(text);
  if (explicit?.count) {
    return {
      count: explicit.count,
      confidence: explicit.confidence,
      notes: `From website: ${explicit.source.replace(/_/g, ' ')}.`,
    };
  }

  if (
    crewType === 'single_crew' ||
    /solo|owner.?operat|one[- ]?man|single[- ]?operator|husband.and.wife/i.test(text)
  ) {
    return {
      count: 1,
      confidence: reviewCount > 15 ? 'medium' : 'low',
      notes: 'Solo / single-crew operator signals.',
    };
  }

  let emp = Number(employeeCount) || 0;
  if (emp <= 0 && reviewCount > 0) {
    emp = estimateEmployees({ reviewCount, types: [], serviceCount }).count;
  }

  return estimateCrewsFromEmployees(emp, crewType);
}

function estimateCrewsFromEmployees(employeeCount, crewType) {
  if (employeeCount <= 0) {
    return { count: null, confidence: 'very_low', notes: 'Not enough data to estimate crew count.' };
  }

  if (employeeCount <= 3) {
    return {
      count: 1,
      confidence: 'low',
      notes: `~${employeeCount} employees — likely 1 owner-led crew.`,
    };
  }

  let admin = 1;
  if (employeeCount > 6) admin = 2;
  if (employeeCount > 18) admin = Math.max(3, Math.round(employeeCount * 0.12));

  const fieldStaff = Math.max(1, employeeCount - admin);
  const AVG_CREW_SIZE = 3;
  let crews = Math.max(1, Math.ceil(fieldStaff / AVG_CREW_SIZE));

  if (crewType === 'multi_crew' && crews < 2 && employeeCount >= 7) crews = 2;
  if (crewType === 'single_crew') crews = 1;

  const confidence =
    employeeCount >= 15 ? 'medium' : employeeCount >= 8 ? 'low' : 'very_low';

  return {
    count: crews,
    confidence,
    notes: `~${fieldStaff} field staff ÷ ~${AVG_CREW_SIZE} per crew (from ~${employeeCount} total, ~${admin} office/admin).`,
  };
}

export function estimateEmployees({ reviewCount = 0, types = [], serviceCount = 0 }) {
  let base = 2;
  if (reviewCount > 200) base = 25;
  else if (reviewCount > 100) base = 15;
  else if (reviewCount > 50) base = 10;
  else if (reviewCount > 20) base = 6;
  else if (reviewCount > 8) base = 4;

  if (types.some((t) => /general_contractor|establishment/i.test(t))) base += 3;
  if (serviceCount > 6) base += 2;

  const confidence =
    reviewCount > 30 ? 'medium' : reviewCount > 5 ? 'low' : 'very_low';

  return { count: base, confidence };
}

export function estimateFinancials(employeeCount, focusType) {
  const isCommercial = focusType === 'commercial' || focusType === 'both';
  const revenuePerEmployee = isCommercial ? 14000 : 9500;
  const margin = isCommercial ? 0.14 : 0.18;

  const monthlyRevenue = Math.round(employeeCount * revenuePerEmployee);
  const monthlyProfit = Math.round(monthlyRevenue * margin);

  return {
    monthlyRevenue,
    monthlyProfit,
    notes: `Est. $${revenuePerEmployee.toLocaleString()}/employee/mo revenue, ${(margin * 100).toFixed(0)}% margin (${focusType || 'unknown'} focus).`,
  };
}

export function inferCrewType(text, employeeCount) {
  const t = (text || '').toLowerCase();
  if (/multi\s*crew|several\s*crew|teams?|fleet|multiple\s*locations/i.test(t))
    return 'multi_crew';
  if (employeeCount >= 12) return 'multi_crew';
  if (/solo|owner.?operat|one.?man|single\s*operator/i.test(t)) return 'single_crew';
  if (employeeCount <= 4) return 'single_crew';
  return employeeCount >= 8 ? 'multi_crew' : 'unknown';
}

export function inferFocusType(text) {
  const t = (text || '').toLowerCase();
  const res =
    /residential|homeowner|hoa\s*maintenance|lawn care|mowing/i.test(t);
  const com =
    /commercial|industrial|property management|hoa\s*landscape|municipal|retail|office/i.test(t);
  if (res && com) return 'both';
  if (com) return 'commercial';
  if (res) return 'residential';
  return 'unknown';
}

export function extractServices(text) {
  const keywords = [
    'lawn mowing', 'landscaping', 'hardscape', 'irrigation', 'snow removal',
    'tree service', 'mulching', 'fertilization', 'pest control', 'landscape design',
    'maintenance', 'sod installation', 'drainage', 'lighting', 'aeration',
  ];
  const t = (text || '').toLowerCase();
  return keywords.filter((k) => t.includes(k));
}

export function extractOwnerHints(htmlText) {
  const owner = { name: null, phone: null, email: null };
  const emailMatch = htmlText.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
  );
  if (emailMatch) {
    const filtered = emailMatch.filter(
      (e) =>
        !/example|wixpress|sentry|wordpress|png|jpg|google/i.test(e)
    );
    owner.email = filtered[0] || null;
  }

  const ownerNameMatch = htmlText.match(
    /(?:owner|founder|president|ceo)[:\s]+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/i
  );
  if (ownerNameMatch) owner.name = ownerNameMatch[1].trim();

  return owner;
}

export { RIVAL_SOFTWARE };
