"""
Enrichment pass — runs after initial Yelp discovery.

Pipeline for each lead:
  1. Google Places API lookup → get verified website, review count, business status
  2. Website scrape (SmartScraperGraph) → owner name/email, services, software signals
  3. Fallback to Yelp detail page if no website found via Places
"""

import time
import logging
import requests
from typing import Dict, Any, Optional

from scrapegraphai.graphs import SmartScraperGraph
from config import (
    GOOGLE_PLACES_API_KEY,
    OLLAMA_MODEL,
    OLLAMA_MODEL_TOKENS,
    SLEEP_BETWEEN_REQUESTS,
)

logger = logging.getLogger(__name__)

GRAPH_CONFIG = {
    "llm": {
        "model": OLLAMA_MODEL,
        "model_tokens": OLLAMA_MODEL_TOKENS,
        "format": "json",
    },
    "verbose": False,
    "headless": True,
}

# Known software signals to detect on company websites
SOFTWARE_KEYWORDS = [
    "jobber", "servicetitan", "service titan", "housecall pro", "thryv", "thryv.com",
    "mhelp desk", "mhelpdesk", "workiz", "field edge", "fieldedge", "kickserv",
    "vcita", "commusoft", "go high level", "gohighlevel",
]

WEBSITE_PROMPT = """
Carefully read this landscaping company's website and extract the following information:
- owner_name: the business owner's name if mentioned anywhere (About page, Meet the Team, footer, contact page). Only provide if clearly stated as owner/founder/president.
- owner_email: the owner's personal or direct email if visible (not a generic info@ address)
- owner_phone: the owner's personal phone if different from the main business line
- company_email: the main contact email for the business (info@, contact@, etc.)
- services: a list of all services this company offers, extracted from their services page or homepage (e.g. ["Lawn Mowing", "Fertilization", "Tree Trimming", "Snow Removal"])
- contractor_type: who they primarily serve — return "Residential", "Commercial", or "Both"
- current_software: the name of any business management or scheduling software they mention using or that powers their booking system. Look for: Jobber, Thryv, ServiceTitan, Housecall Pro, mHelpDesk, Workiz, FieldEdge, etc. Return the exact name if found, null if not sure.
- estimated_crew_count: estimated number of field crews based on any team/about page content, job listings, or fleet descriptions (integer or null)
- employee_count: estimated total number of employees if stated or clearly implied (integer or null)
- service_area: list of cities, counties, or regions they serve (list of strings or null)
- founded_year: year the company was founded if stated (integer or null)
- has_online_booking: true if the site has an online booking form or button, false otherwise

Return only a JSON object with these exact keys. Use null for anything not found — do not guess or fabricate values.
"""

YELP_DETAIL_PROMPT = """
Extract from this Yelp business detail page:
- owner_name: owner or manager name if shown in "Meet the Owner" or similar section (string or null)
- company_email: contact email if shown (string or null)
- services: list of services offered based on the listing (list of strings)
- contractor_type: "Residential", "Commercial", or "Both" based on description and categories
- description: the "From the Business" or about text written by the owner (string or null)
- amenities: any amenities or specialties listed (list of strings or null)
- years_in_business: number of years in business if shown (integer or null)

Return a JSON object with these keys. Use null for anything not found.
"""


def google_places_lookup(company_name: str, city: str, state: str) -> Optional[Dict]:
    """
    Look up a business via Google Places API v1 (New).
    Returns the first matching place dict, or None.
    Requires GOOGLE_PLACES_API_KEY in .env.
    """
    if not GOOGLE_PLACES_API_KEY:
        return None

    url = "https://places.googleapis.com/v1/places:searchText"
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
        "X-Goog-FieldMask": ",".join([
            "places.id",
            "places.displayName",
            "places.formattedAddress",
            "places.nationalPhoneNumber",
            "places.websiteUri",
            "places.rating",
            "places.userRatingCount",
            "places.businessStatus",
            "places.types",
            "places.regularOpeningHours",
        ]),
    }
    payload = {
        "textQuery": f"{company_name} landscaping {city} {state}",
        "maxResultCount": 1,
    }

    try:
        resp = requests.post(url, json=payload, headers=headers, timeout=12)
        resp.raise_for_status()
        data = resp.json()
        places = data.get("places", [])
        return places[0] if places else None
    except Exception as e:
        logger.warning(f"Google Places API error for '{company_name}': {e}")
        return None


def scrape_website(website_url: str) -> Dict[str, Any]:
    """Scrape a company's own website for enrichment data."""
    try:
        graph = SmartScraperGraph(
            prompt=WEBSITE_PROMPT,
            source=website_url,
            config=GRAPH_CONFIG,
        )
        result = graph.run()
        time.sleep(SLEEP_BETWEEN_REQUESTS)
        return result if isinstance(result, dict) else {}
    except Exception as e:
        logger.warning(f"Website scrape failed for {website_url}: {e}")
        return {}


def scrape_yelp_detail(yelp_url: str) -> Dict[str, Any]:
    """Fallback: scrape the Yelp business detail page."""
    if not yelp_url:
        return {}
    try:
        graph = SmartScraperGraph(
            prompt=YELP_DETAIL_PROMPT,
            source=yelp_url,
            config=GRAPH_CONFIG,
        )
        result = graph.run()
        time.sleep(SLEEP_BETWEEN_REQUESTS)
        return result if isinstance(result, dict) else {}
    except Exception as e:
        logger.warning(f"Yelp detail scrape failed for {yelp_url}: {e}")
        return {}


def detect_software_from_text(text: str) -> Optional[str]:
    """Scan text for known software product names."""
    if not text:
        return None
    text_lower = text.lower()
    for keyword in SOFTWARE_KEYWORDS:
        if keyword in text_lower:
            return keyword.title().replace(" ", "")
    return None


def enrich_lead(lead: Dict[str, Any]) -> Dict[str, Any]:
    """
    Full enrichment pipeline for a single raw lead.
    Mutates and returns an enriched copy.
    """
    enriched = dict(lead)
    company_name = enriched.get("company_name", "")
    city = enriched.get("source_city", "")
    state = enriched.get("source_state", "")
    website = enriched.get("website") or ""
    yelp_url = enriched.get("yelp_url") or ""

    # --- Step 1: Google Places API ---
    places = google_places_lookup(company_name, city, state)
    if places:
        enriched["google_place_id"] = places.get("id")
        enriched["google_business_status"] = places.get("businessStatus", "UNKNOWN")
        # Prefer Places data for rating/review count (more reliable than Yelp scrape)
        if places.get("rating"):
            enriched["google_rating"] = places["rating"]
        if places.get("userRatingCount"):
            enriched["google_review_count"] = places["userRatingCount"]
        # Use Places website if we don't already have one
        if places.get("websiteUri") and not website:
            website = places["websiteUri"]
            enriched["website"] = website
        # Phone fallback
        if places.get("nationalPhoneNumber") and not enriched.get("phone"):
            enriched["phone"] = places["nationalPhoneNumber"]
    else:
        enriched["google_business_status"] = "NOT_FOUND"
        enriched["google_place_id"] = None

    # --- Step 2: Website scrape (preferred) or Yelp detail fallback ---
    web_data: Dict[str, Any] = {}
    if website and website.startswith("http"):
        logger.info(f"    → Scraping website: {website}")
        web_data = scrape_website(website)
    elif yelp_url:
        logger.info(f"    → Falling back to Yelp detail: {yelp_url}")
        web_data = scrape_yelp_detail(yelp_url)

    # Merge enrichment fields (only overwrite if we got a non-null value)
    for field in [
        "owner_name", "owner_email", "owner_phone", "company_email",
        "services", "contractor_type", "current_software",
        "estimated_crew_count", "employee_count", "service_area",
        "founded_year", "has_online_booking", "description",
    ]:
        val = web_data.get(field)
        if val is not None and val != "":
            enriched[field] = val

    # Software detection fallback: scan description/highlights for software names
    if not enriched.get("current_software"):
        blob = " ".join(filter(None, [
            enriched.get("highlights", ""),
            enriched.get("description", ""),
            str(enriched.get("categories", "")),
        ]))
        detected = detect_software_from_text(blob)
        if detected:
            enriched["current_software"] = detected

    # Normalize website field
    if not enriched.get("website"):
        enriched["website"] = "N/A"

    return enriched
