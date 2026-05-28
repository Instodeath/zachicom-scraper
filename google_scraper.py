"""
Google Places discovery scraper — finds landscaping businesses by city.
Uses the Places API (New) searchText endpoint with pagination.
Returns the same schema as yelp_scraper so the pipeline is drop-in compatible.
"""

import logging
import time
from typing import Any, Dict, List, Optional

import requests

from config import GOOGLE_PLACES_API_KEY, SLEEP_BETWEEN_REQUESTS

logger = logging.getLogger(__name__)

PLACES_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"

FIELD_MASK = ",".join([
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.addressComponents",
    "places.nationalPhoneNumber",
    "places.internationalPhoneNumber",
    "places.websiteUri",
    "places.rating",
    "places.userRatingCount",
    "places.businessStatus",
    "places.types",
    "places.primaryTypeDisplayName",
    "places.editorialSummary",
    "nextPageToken",
])

RESULTS_PER_PAGE = 20
MAX_PAGES = 3  # up to 60 results per city


def _fetch_page(query: str, page_token: Optional[str] = None) -> Dict:
    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
        "X-Goog-FieldMask": FIELD_MASK,
    }
    payload: Dict[str, Any] = {
        "textQuery": query,
        "maxResultCount": RESULTS_PER_PAGE,
    }
    if page_token:
        payload["pageToken"] = page_token

    resp = requests.post(PLACES_SEARCH_URL, json=payload, headers=headers, timeout=12)
    resp.raise_for_status()
    return resp.json()


def _parse_address_components(components: List[Dict]) -> Dict[str, str]:
    """Extract city, state, zip from addressComponents list."""
    result: Dict[str, str] = {}
    type_map = {
        "locality": "city",
        "administrative_area_level_1": "state",
        "postal_code": "zip_code",
    }
    for comp in components:
        for t in comp.get("types", []):
            if t in type_map:
                key = type_map[t]
                # Use short_text for state (abbreviation), long_text for others
                if t == "administrative_area_level_1":
                    result[key] = comp.get("shortText", comp.get("longText", ""))
                else:
                    result[key] = comp.get("longText", "")
    return result


def _place_to_lead(place: Dict, source_city: str, source_state: str) -> Optional[Dict]:
    """Convert a Places API result into the lead schema."""
    name = (place.get("displayName") or {}).get("text", "").strip()
    if not name:
        return None

    # Skip permanently closed businesses
    if place.get("businessStatus") == "PERMANENTLY_CLOSED":
        return None

    addr_parts = _parse_address_components(place.get("addressComponents", []))

    summary = place.get("editorialSummary") or {}
    primary_type = place.get("primaryTypeDisplayName") or {}

    return {
        "company_name": name,
        "phone": place.get("nationalPhoneNumber") or place.get("internationalPhoneNumber"),
        "address": place.get("formattedAddress"),
        "city": addr_parts.get("city", source_city),
        "state": addr_parts.get("state", source_state),
        "zip_code": addr_parts.get("zip_code"),
        "rating": place.get("rating"),
        "review_count": place.get("userRatingCount"),
        "website": place.get("websiteUri"),
        "yelp_url": None,
        "categories": [primary_type.get("text")] if primary_type.get("text") else place.get("types", [])[:3],
        "is_claimed": None,
        "highlights": summary.get("text"),
        "google_place_id": place.get("id"),
        "google_business_status": place.get("businessStatus", "UNKNOWN"),
        "source_city": source_city,
        "source_state": source_state,
        "source": "google_places",
    }


def scrape_google_city(city: str, state: str) -> List[Dict[str, Any]]:
    """
    Discover landscaping businesses in a city via Google Places searchText.
    Returns a deduplicated list of raw business dicts.
    """
    if not GOOGLE_PLACES_API_KEY:
        logger.warning("  Google Places API key not configured — skipping")
        return []

    query = f"landscaping lawn care {city} {state}"
    all_businesses: List[Dict[str, Any]] = []
    seen_ids: set = set()
    page_token: Optional[str] = None

    for page in range(1, MAX_PAGES + 1):
        logger.info(f"  Google Places [{city}, {state}] page {page}/{MAX_PAGES}: \"{query}\"")
        try:
            data = _fetch_page(query, page_token)
        except Exception as e:
            logger.warning(f"  Google Places error [{city}, {state} page {page}]: {e}")
            break

        places = data.get("places", [])
        if not places:
            logger.info(f"  No results on page {page} — stopping pagination")
            break

        new_count = 0
        for place in places:
            place_id = place.get("id", "")
            if place_id in seen_ids:
                continue
            seen_ids.add(place_id)

            lead = _place_to_lead(place, city, state)
            if lead:
                all_businesses.append(lead)
                new_count += 1

        logger.info(f"  Page {page}: {new_count} new businesses")

        page_token = data.get("nextPageToken")
        if not page_token:
            break

        time.sleep(SLEEP_BETWEEN_REQUESTS)

    logger.info(f"  Total for {city}, {state}: {len(all_businesses)} businesses")
    return all_businesses
