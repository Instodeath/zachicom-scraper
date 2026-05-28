"""
Zachicom Lead Scraper — main entry point.

Runs one scrape cycle immediately on startup, then loops every LOOP_INTERVAL_MINUTES.

Usage:
    python main.py

Requirements:
    - Python 3.12+
    - Ollama running locally: ollama serve
    - llama3.2 model: ollama pull llama3.2
    - .env file with GOOGLE_PLACES_API_KEY (optional but recommended)
    - pip install -r requirements.txt
    - playwright install
"""

import logging
import os
import sys
import time
import schedule
from datetime import datetime

from cities import get_next_city_batch
from google_scraper import scrape_google_city
from yelp_scraper import scrape_yelp_city
from enrichment import enrich_lead
from scorer import score_lead
from storage import save_leads, get_lead_count
from config import LOOP_INTERVAL_MINUTES, LEADS_FILE, DATA_DIR
from db import init_db
from dashboard import start_dashboard, DASHBOARD_PORT

# ── Logging setup ──────────────────────────────────────────────────────────────

os.makedirs(DATA_DIR, exist_ok=True)
LOG_FILE = os.path.join(DATA_DIR, "scraper.log")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(LOG_FILE, encoding="utf-8"),
    ],
)
logger = logging.getLogger("zachicom")


# ── Core cycle ─────────────────────────────────────────────────────────────────

def run_scrape_cycle():
    start_time = datetime.now()
    lead_count_before = get_lead_count()

    logger.info("━" * 60)
    logger.info(f"CYCLE START — {start_time.strftime('%Y-%m-%d %H:%M:%S')}")
    logger.info(f"Leads in database: {lead_count_before}")
    logger.info("━" * 60)

    # 1. Get next city batch
    try:
        city_batch = get_next_city_batch()
    except Exception as e:
        logger.error(f"Failed to get city batch: {e}")
        return

    # 2. Discover businesses for each city (Google Places primary, Yelp fallback)
    all_raw_leads = []
    for city, state in city_batch:
        logger.info(f"Scraping: {city}, {state}")
        try:
            businesses = scrape_google_city(city, state)
            if not businesses:
                logger.info(f"  Google Places returned nothing — trying Yelp fallback")
                businesses = scrape_yelp_city(city, state)
            all_raw_leads.extend(businesses)
        except Exception as e:
            logger.error(f"Scrape failed [{city}, {state}]: {e}")

    logger.info(f"Raw leads collected: {len(all_raw_leads)}")

    if not all_raw_leads:
        logger.warning("No leads collected this cycle — check Yelp connectivity")
        return

    # 3. Enrich + score + save each lead immediately
    added = 0
    for i, lead in enumerate(all_raw_leads, start=1):
        name = lead.get("company_name", "unknown")
        logger.info(f"  Enriching [{i}/{len(all_raw_leads)}]: {name}")
        try:
            enriched = enrich_lead(lead)
        except Exception as e:
            logger.error(f"  Enrichment failed for '{name}': {e}")
            enriched = dict(lead)

        try:
            enriched["lead_quality"] = score_lead(enriched)
        except Exception as e:
            logger.error(f"  Scoring failed for '{name}': {e}")
            enriched["lead_quality"] = 5

        try:
            added += save_leads([enriched])
        except Exception as e:
            logger.error(f"  Save failed for '{name}': {e}")

    elapsed = (datetime.now() - start_time).total_seconds()
    lead_count_after = get_lead_count()

    logger.info("━" * 60)
    logger.info(f"CYCLE COMPLETE in {elapsed:.0f}s")
    logger.info(f"New leads added: {added}")
    logger.info(f"Total in database: {lead_count_after}")
    logger.info(f"Output: {LEADS_FILE}")
    logger.info("━" * 60)


# ── Entry point ────────────────────────────────────────────────────────────────

def main():
    logger.info("=" * 60)
    logger.info("  Zachicom Lead Scraper")
    logger.info("  Landscaping B2B Lead Generation")
    logger.info("=" * 60)
    logger.info(f"Output file: {LEADS_FILE}")
    logger.info(f"Loop interval: every {LOOP_INTERVAL_MINUTES} minutes")
    logger.info("")

    # Init DB and start dashboard before first scrape
    init_db()
    start_dashboard()
    logger.info(f"Dashboard → http://localhost:{DASHBOARD_PORT}  |  API → http://localhost:{DASHBOARD_PORT}/api/leads")
    logger.info("")

    # Run immediately on startup
    run_scrape_cycle()

    # Then on schedule
    schedule.every(LOOP_INTERVAL_MINUTES).minutes.do(run_scrape_cycle)
    logger.info(f"Next cycle in {LOOP_INTERVAL_MINUTES} minutes. Press Ctrl+C to stop.")

    try:
        while True:
            schedule.run_pending()
            time.sleep(15)
    except KeyboardInterrupt:
        logger.info("Scraper stopped by user.")
        sys.exit(0)


if __name__ == "__main__":
    main()
