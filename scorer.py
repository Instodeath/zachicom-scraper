"""
Lead quality scorer — rates leads 1–10 against Zachicom's ICP.

Primary ICP (Zachicom sweet spot):
  - Owner-operator, 1–3 crews, still on the mower/truck
  - Repeat residential maintenance (mowing, cleanups, routeable work)
  - NOT currently using a modern field-service platform
  - Drowning in admin: missed calls, slow estimates, late invoices

Secondary ICP:
  - Growing multi-crew ops (4–6 crews) needing dispatch logic

Not the buyer:
  - Large design-build firms (7+ crews, complex installs)
  - Already on Jobber / ServiceTitan / Housecall Pro
  - Solo operators with no online presence (too small to close)
"""

from typing import Dict, Any, Optional, Tuple

# Competitor platforms — presence lowers urgency (they already bought something)
COMPETITOR_SOFTWARE = {
    "jobber": -4,
    "servicetitan": -3,
    "service titan": -3,
    "housecall pro": -3,
    "housecallpro": -3,
    "thryv": -2,
    "mhelp desk": -2,
    "mhelpdesk": -2,
    "workiz": -2,
    "fieldedge": -2,
    "field edge": -2,
    "kickserv": -2,
    "commusoft": -2,
    "vcita": -1,
}

# Software signals that mean they're running on manual stack (prime target)
MANUAL_STACK_SIGNALS = ["pen & paper", "pen and paper", "spreadsheet", "google sheets", "notepad"]


def _parse_int(val) -> Optional[int]:
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def estimate_crew_count(lead: Dict[str, Any]) -> int:
    """Estimate crew count from available signals."""
    # Explicit crew count from enrichment
    cc = _parse_int(lead.get("estimated_crew_count"))
    if cc is not None and cc > 0:
        return cc

    # Derive from employee count (rough: 2.5 field workers per crew)
    ec = _parse_int(lead.get("employee_count"))
    if ec is not None and ec > 0:
        return max(1, round(ec / 2.5))

    # Proxy: Google review count as size signal
    reviews = _parse_int(lead.get("google_review_count")) or _parse_int(lead.get("review_count")) or 0
    if reviews < 8:
        return 1
    elif reviews < 40:
        return 2
    elif reviews < 120:
        return 3
    elif reviews < 300:
        return 5
    else:
        return 8


def estimate_profit(lead: Dict[str, Any]) -> Tuple[int, int]:
    """
    Estimate monthly and annual profit.

    Industry averages for residential landscaping maintenance:
    - Revenue per crew/year: ~$220k (2-3 workers × avg billing rate × ~1,200 hrs)
    - Net profit margin: ~18%

    Returns (monthly_profit, annual_profit) as integers.
    """
    crews = estimate_crew_count(lead)

    # Adjust revenue per crew based on contractor type
    contractor_type = (lead.get("contractor_type") or "").lower()
    if "commercial" in contractor_type and "residential" not in contractor_type:
        revenue_per_crew = 350_000  # Commercial contracts are higher value
    elif "both" in contractor_type:
        revenue_per_crew = 270_000
    else:
        revenue_per_crew = 220_000  # Pure residential

    annual_revenue = crews * revenue_per_crew
    annual_profit = round(annual_revenue * 0.18)
    monthly_profit = round(annual_profit / 12)

    return monthly_profit, annual_profit


def score_lead(lead: Dict[str, Any]) -> int:
    """
    Score a lead 1–10 against Zachicom's ICP.

    Scoring is additive from a baseline of 5.
    Result is clamped to [1, 10].
    """
    score = 5

    # ── Crew size (most important ICP signal) ──────────────────────────────
    crew_count = estimate_crew_count(lead)
    lead["_estimated_crews"] = crew_count  # store for profit calc

    if 1 <= crew_count <= 3:
        score += 3   # Primary ICP sweet spot
    elif crew_count == 0:
        score -= 2   # Solo / no real operation
    elif 4 <= crew_count <= 6:
        score += 1   # Secondary ICP (multi-crew tier)
    else:
        score -= 2   # 7+ crews → likely enterprise or design-build firm

    # ── Current software ───────────────────────────────────────────────────
    software_raw = (lead.get("current_software") or "").lower().strip()

    # Check for manual stack (perfect prospect)
    if any(sig in software_raw for sig in MANUAL_STACK_SIGNALS):
        score += 2

    # Check for competitor software
    else:
        for sw, penalty in COMPETITOR_SOFTWARE.items():
            if sw in software_raw:
                score += penalty
                break

    # ── Online presence ────────────────────────────────────────────────────
    website = lead.get("website") or ""
    has_website = website and website != "N/A" and website.startswith("http")
    if has_website:
        score += 1  # Reachable + some digital awareness

    # Online booking widget → they're aware of automation tools but may still need Zachicom
    if lead.get("has_online_booking"):
        score += 0  # Neutral — already have one; Zachicom still fits

    # ── Google Business Profile & reviews ──────────────────────────────────
    status = lead.get("google_business_status", "")
    if status == "OPERATIONAL":
        score += 1
    elif status in ("CLOSED_PERMANENTLY", "CLOSED_TEMPORARILY"):
        score -= 3  # Dead lead
    elif status == "NOT_FOUND":
        score -= 1  # No Google presence = harder to reach

    review_count = (
        _parse_int(lead.get("google_review_count"))
        or _parse_int(lead.get("review_count"))
        or 0
    )
    rating = lead.get("google_rating") or lead.get("rating") or 0

    if 10 <= review_count <= 150:
        score += 1   # Active, right-sized business
    elif review_count < 5:
        score -= 1   # Too new or too small
    elif review_count > 300:
        score -= 1   # Likely larger/enterprise

    # Good rating + active → established operator who cares about reputation
    if rating >= 4.5 and review_count >= 15:
        score += 1

    # ── Contractor type ────────────────────────────────────────────────────
    contractor_type = (lead.get("contractor_type") or "").lower()
    if "residential" in contractor_type:
        score += 1   # Primary ICP target market
    if "commercial" in contractor_type and "residential" not in contractor_type:
        score -= 1   # Not the primary buyer; harder sell

    # ── Owner contact reachability ─────────────────────────────────────────
    if lead.get("owner_name") and (lead.get("owner_email") or lead.get("owner_phone")):
        score += 1   # Direct contact — highest quality
    elif lead.get("owner_name") or lead.get("owner_email"):
        score += 0   # Partial contact info — still useful

    # ── Company email available ────────────────────────────────────────────
    if lead.get("company_email"):
        score += 0   # Available but not as valuable as owner contact

    return max(1, min(10, score))
