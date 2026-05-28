/** Known landscaping / lawn automation competitors — auto-discovered, no manual entry required. */

export const RIVAL_CATALOG = [
  {
    company_name: 'Jobber',
    automation_product: 'Jobber',
    website_url: 'https://getjobber.com',
    pricing_url: 'https://getjobber.com/pricing/',
    services_offered: 'Scheduling, quoting, invoicing, CRM for home service businesses',
    target_market: 'SMB lawn care & landscaping',
    textPatterns: [/jobber/i, /getjobber/i, /clienthub\.jobber/i],
    urlPatterns: [/jobber\.com/i, /getjobber\.com/i],
  },
  {
    company_name: 'LMN',
    automation_product: 'LMN',
    website_url: 'https://www.golmn.com',
    pricing_url: 'https://www.golmn.com/pricing',
    services_offered: 'Estimating, budgeting, scheduling for landscape contractors',
    target_market: 'Mid-size landscape companies',
    textPatterns: [/\blmn\b/i, /landscape\s*management\s*network/i, /golmn/i],
    urlPatterns: [/golmn\.com/i, /lmn\.io/i],
  },
  {
    company_name: 'Aspire',
    automation_product: 'Aspire',
    website_url: 'https://www.youraspire.com',
    pricing_url: 'https://www.youraspire.com',
    services_offered: 'Operations & ERP for larger landscape firms',
    target_market: 'Commercial & multi-crew contractors',
    textPatterns: [/youraspire/i, /aspire\s*(landscape|software)/i],
    urlPatterns: [/youraspire\.com/i, /aspiresoftware\.com/i],
  },
  {
    company_name: 'Service Autopilot',
    automation_product: 'Service Autopilot',
    website_url: 'https://www.serviceautopilot.com',
    pricing_url: 'https://www.serviceautopilot.com/pricing',
    services_offered: 'Marketing automation + field service ops for lawn care',
    target_market: 'Residential lawn care',
    textPatterns: [/service\s*autopilot/i, /serviceautopilot/i],
    urlPatterns: [/serviceautopilot\.com/i],
  },
  {
    company_name: 'SingleOps',
    automation_product: 'SingleOps',
    website_url: 'https://www.singleops.com',
    pricing_url: 'https://www.singleops.com/pricing',
    services_offered: 'Sales, production, billing for green industry',
    target_market: 'Landscape & tree care',
    textPatterns: [/singleops/i],
    urlPatterns: [/singleops\.com/i],
  },
  {
    company_name: 'Arborgold',
    automation_product: 'Arborgold',
    website_url: 'https://www.arborgold.com',
    pricing_url: 'https://www.arborgold.com/pricing',
    services_offered: 'CRM & scheduling for tree and lawn care',
    target_market: 'Tree care & lawn',
    textPatterns: [/arborgold/i],
    urlPatterns: [/arborgold\.com/i],
  },
  {
    company_name: 'Housecall Pro',
    automation_product: 'Housecall Pro',
    website_url: 'https://www.housecallpro.com',
    pricing_url: 'https://www.housecallpro.com/pricing',
    services_offered: 'Booking, dispatch, payments for home services',
    target_market: 'Home services including lawn',
    textPatterns: [/housecall\s*pro/i, /housecallpro/i],
    urlPatterns: [/housecallpro\.com/i],
  },
  {
    company_name: 'ServiceTitan',
    automation_product: 'ServiceTitan',
    website_url: 'https://www.servicetitan.com',
    pricing_url: 'https://www.servicetitan.com',
    services_offered: 'Enterprise FSM platform',
    target_market: 'Larger HVAC/plumbing/landscape ops',
    textPatterns: [/servicetitan/i],
    urlPatterns: [/servicetitan\.com/i],
  },
  {
    company_name: 'Yardbook',
    automation_product: 'Yardbook',
    website_url: 'https://www.yardbook.com',
    pricing_url: 'https://www.yardbook.com/pricing',
    services_offered: 'Simple scheduling & billing for lawn care',
    target_market: 'Solo & small lawn crews',
    textPatterns: [/yardbook/i],
    urlPatterns: [/yardbook\.com/i],
  },
  {
    company_name: 'FieldPulse',
    automation_product: 'FieldPulse',
    website_url: 'https://www.fieldpulse.com',
    pricing_url: 'https://www.fieldpulse.com/pricing',
    services_offered: 'Field service management & estimates',
    target_market: 'SMB contractors',
    textPatterns: [/fieldpulse/i],
    urlPatterns: [/fieldpulse\.com/i],
  },
  {
    company_name: 'RealGreen',
    automation_product: 'RealGreen',
    website_url: 'https://www.realgreen.com',
    pricing_url: 'https://www.realgreen.com',
    services_offered: 'Lawn & pest industry business software',
    target_market: 'Lawn care & pest control',
    textPatterns: [/realgreen/i],
    urlPatterns: [/realgreen\.com/i],
  },
  {
    company_name: 'Clip',
    automation_product: 'Clip',
    website_url: 'https://www.clipitc.com',
    pricing_url: 'https://www.clipitc.com',
    services_offered: 'Lawn care routing & billing',
    target_market: 'Lawn maintenance companies',
    textPatterns: [/\bclip\b.*(?:lawn|landscape|software)/i, /clipitc/i],
    urlPatterns: [/clipitc\.com/i],
  },
];

export function detectRivalsInContent(htmlText, pageUrl = '') {
  const combined = `${htmlText}\n${pageUrl}`;
  const hits = [];

  for (const rival of RIVAL_CATALOG) {
    const textHit = rival.textPatterns.some((p) => p.test(combined));
    const urlHit = rival.urlPatterns.some((p) => p.test(combined));
    if (textHit || urlHit) {
      hits.push({
        ...rival,
        evidence: urlHit
          ? `URL/link match (${rival.automation_product})`
          : `Text mention (${rival.automation_product})`,
        confidence: urlHit ? 'high' : 'medium',
      });
    }
  }

  const seen = new Set();
  return hits.filter((h) => {
    if (seen.has(h.automation_product)) return false;
    seen.add(h.automation_product);
    return true;
  });
}

const BATTLECARDS = {
  Jobber: {
    strengths: 'Easy onboarding, strong mobile app, popular with SMB lawn',
    weaknesses: 'Limited commercial/enterprise features, can get expensive at scale',
    your_pitch: 'Position deeper automation + commercial workflows vs Jobber simplicity ceiling',
  },
  LMN: {
    strengths: 'Strong estimating & budgeting for landscape',
    weaknesses: 'Steeper learning curve, pricing opaque',
    your_pitch: 'Faster time-to-value and modern UX vs LMN complexity',
  },
  Aspire: {
    strengths: 'Built for large multi-crew commercial ops',
    weaknesses: 'Heavy implementation, enterprise cost',
    your_pitch: 'Mid-market sweet spot — power without Aspire overhead',
  },
  'Service Autopilot': {
    strengths: 'Marketing automation bundled for lawn care',
    weaknesses: 'Less flexible outside residential lawn',
    your_pitch: 'Broader landscaping ops + commercial mix',
  },
};

export function getBattlecard(product) {
  return BATTLECARDS[product] || null;
}
