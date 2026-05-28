import os
from dotenv import load_dotenv

load_dotenv()

# --- API Keys ---
GOOGLE_PLACES_API_KEY = os.getenv("GOOGLE_PLACES_API_KEY", "")

# --- LLM (Ollama local by default) ---
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "ollama/llama3.2")
OLLAMA_MODEL_TOKENS = int(os.getenv("OLLAMA_MODEL_TOKENS", "8192"))

# --- Scraping settings ---
YELP_PAGES_PER_CITY = int(os.getenv("YELP_PAGES_PER_CITY", "3"))   # 10 results/page = 30 per city
CITIES_PER_RUN = int(os.getenv("CITIES_PER_RUN", "50"))             # 30% throughput cap — tune for your VPS
SLEEP_BETWEEN_REQUESTS = float(os.getenv("SLEEP_BETWEEN_REQUESTS", "3.0"))
LOOP_INTERVAL_MINUTES = int(os.getenv("LOOP_INTERVAL_MINUTES", "60"))

# Filter to specific states (comma-separated abbreviations), or leave blank for all
TARGET_STATES = [s.strip() for s in os.getenv("TARGET_STATES", "").split(",") if s.strip()] or None

# --- File paths ---
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
PROGRESS_FILE = os.path.join(DATA_DIR, "progress.json")
LEADS_FILE = os.path.join(DATA_DIR, "leads.xlsx")
LEADS_LOG_CSV = os.path.join(DATA_DIR, "leads_log.csv")
CITIES_FILE = os.path.join(BASE_DIR, "cities", "us_cities.csv")
LOG_FILE = os.path.join(DATA_DIR, "scraper.log")
