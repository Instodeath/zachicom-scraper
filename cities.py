"""
City list management and progress tracking.
The scraper iterates through cities round-robin, resuming where it left off each loop.
"""

import csv
import json
import os
import logging
from typing import List, Tuple

from config import PROGRESS_FILE, CITIES_FILE, CITIES_PER_RUN, TARGET_STATES, DATA_DIR

logger = logging.getLogger(__name__)


def load_cities() -> List[Tuple[str, str]]:
    """Load (city, state_abbr) pairs from CSV, optionally filtered by TARGET_STATES."""
    cities = []
    with open(CITIES_FILE, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            state = row["state_abbr"].strip()
            city = row["city"].strip()
            if TARGET_STATES and state not in TARGET_STATES:
                continue
            if city and state:
                cities.append((city, state))
    logger.info(f"Loaded {len(cities)} cities" + (f" (filtered to {TARGET_STATES})" if TARGET_STATES else ""))
    return cities


def load_progress() -> dict:
    if os.path.exists(PROGRESS_FILE):
        with open(PROGRESS_FILE) as f:
            return json.load(f)
    return {"current_index": 0, "total_runs": 0, "total_cities_processed": 0}


def save_progress(progress: dict):
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(PROGRESS_FILE, "w") as f:
        json.dump(progress, f, indent=2)


def get_next_city_batch() -> List[Tuple[str, str]]:
    """
    Return the next CITIES_PER_RUN cities to process.
    Wraps around the full list so every city gets hit over time.
    """
    cities = load_cities()
    if not cities:
        raise RuntimeError(f"No cities loaded. Check {CITIES_FILE}")

    progress = load_progress()
    idx = progress["current_index"]
    total = len(cities)

    batch = [cities[(idx + i) % total] for i in range(CITIES_PER_RUN)]

    progress["current_index"] = (idx + CITIES_PER_RUN) % total
    progress["total_runs"] = progress.get("total_runs", 0) + 1
    progress["total_cities_processed"] = progress.get("total_cities_processed", 0) + len(batch)
    save_progress(progress)

    logger.info(f"Run #{progress['total_runs']} — processing {len(batch)} cities starting at index {idx} ({batch[0][0]}, {batch[0][1]} → {batch[-1][0]}, {batch[-1][1]})")
    return batch
