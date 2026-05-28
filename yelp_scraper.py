"""
Yelp scraper — discovers landscaping companies by city using SmartScraperGraph.
Paginates through Yelp search results (10 results/page) for each city.
"""

import time
import logging
from typing import List, Dict, Any

from scrapegraphai.graphs import SmartScraperGraph
from config import OLLAMA_MODEL, OLLAMA_MODEL_TOKENS, SLEEP_BETWEEN_REQUESTS, YELP_PAGES_PER_CITY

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

YELP_SEARCH_PROMPT = """
Extract all landscaping business listings shown on this Yelp search results page.
For each business listing, extract:
- company_name: the business name (string)
- phone: phone number as shown (string or null)
- address: street address (string or null)
- city: city name (string or null)
- state: state abbreviation (string or null)
- zip_code: ZIP code (string or null)
- rating: star rating as a number e.g. 4.5 (float or null)
- review_count: total number of reviews as an integer (int or null)
- website: the business's own website URL if shown — NOT a yelp.com URL (string or null)
- yelp_url: the full yelp.com URL for this specific business listing (string or null)
- categories: list of service category labels shown under the business name e.g. ["Lawn Services", "Landscaping"] (list of strings)
- is_claimed: true if the Yelp profile shows a "claimed" badge, false or null otherwise (bool or null)
- highlights: any short description or highlight text shown in the listing (string or null)

Only include actual landscaping/lawn care businesses — skip paid ads, unrelated results, and navigation elements.
If the page has no business listings, return an empty list.

Return a JSON object: { "businesses": [ ... ] }
"""


def _build_yelp_url(city: str, state: str, page: int) -> str:
    city_encoded = city.replace(" ", "+")
    start = page * 10
    return (
        f"https://www.yelp.com/search"
        f"?find_desc=landscaping+lawn+care+grass+cutting"
        f"&find_loc={city_encoded}%2C+{state}"
        f"&start={start}"
    )


def scrape_yelp_city(city: str, state: str) -> List[Dict[str, Any]]:
    """
    Scrape Yelp search results for landscapers in a given city.
    Returns a deduplicated list of raw business dicts.
    """
    all_businesses: List[Dict[str, Any]] = []
    seen_names: set = set()

    for page in range(YELP_PAGES_PER_CITY):
        url = _build_yelp_url(city, state, page)
        logger.info(f"  Yelp [{city}, {state}] page {page + 1}/{YELP_PAGES_PER_CITY}: {url}")

        try:
            graph = SmartScraperGraph(
                prompt=YELP_SEARCH_PROMPT,
                source=url,
                config=GRAPH_CONFIG,
            )
            result = graph.run()

            if not isinstance(result, dict):
                logger.warning(f"  Unexpected result type: {type(result)}")
                break

            # SmartScraperGraph returns results under "content" key, not "businesses"
            businesses = result.get("businesses") or result.get("content") or []
            if not businesses:
                logger.info(f"  No results on page {page + 1} — stopping pagination")
                break

            new_count = 0
            for biz in businesses:
                name = (biz.get("company_name") or "").strip()
                if not name:
                    continue
                dedup_key = name.lower()
                if dedup_key in seen_names:
                    continue
                seen_names.add(dedup_key)
                biz["source_city"] = city
                biz["source_state"] = state
                biz["source"] = "yelp"
                all_businesses.append(biz)
                new_count += 1

            logger.info(f"  Page {page + 1}: {new_count} new businesses")

        except Exception as e:
            logger.warning(f"  Yelp scrape error [{city}, {state} page {page + 1}]: {e}")

        time.sleep(SLEEP_BETWEEN_REQUESTS)

    logger.info(f"  Total for {city}, {state}: {len(all_businesses)} businesses")
    return all_businesses
