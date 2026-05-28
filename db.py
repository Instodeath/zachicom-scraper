"""
SQLite persistence layer — one row per lead, same schema as COLUMNS in storage.py.
All writes happen immediately so the dashboard always has fresh data.
"""

import sqlite3
import os
from typing import Any, Dict, List

from config import DATA_DIR

DB_PATH = os.path.join(DATA_DIR, "leads.db")

# Must stay in sync with COLUMNS in storage.py
FIELDS = [
    "company_name",
    "phone",
    "company_email",
    "employee_count",
    "estimated_crew_count",
    "estimated_monthly_profit",
    "estimated_annual_profit",
    "address",
    "contractor_type",
    "services",
    "website",
    "current_software",
    "google_business_status",
    "google_rating",
    "google_review_count",
    "owner_name",
    "owner_phone",
    "owner_email",
    "lead_quality",
]


def _conn() -> sqlite3.Connection:
    os.makedirs(DATA_DIR, exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    cols = ", ".join(f'"{f}" TEXT' for f in FIELDS)
    with _conn() as con:
        con.execute(f"""
            CREATE TABLE IF NOT EXISTS leads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scraped_at TEXT DEFAULT (datetime('now','localtime')),
                {cols},
                UNIQUE(company_name, address)
            )
        """)


def insert_lead(row: Dict[str, Any]):
    """Insert one lead; silently skips duplicates (same company_name + address)."""
    placeholders = ", ".join("?" for _ in FIELDS)
    col_list = ", ".join(f'"{f}"' for f in FIELDS)
    values = [str(row.get(f, "") or "") for f in FIELDS]
    with _conn() as con:
        con.execute(
            f"INSERT OR IGNORE INTO leads ({col_list}) VALUES ({placeholders})",
            values,
        )


def get_all_leads() -> List[Dict]:
    with _conn() as con:
        rows = con.execute(
            "SELECT scraped_at, " + ", ".join(f'"{f}"' for f in FIELDS) +
            " FROM leads ORDER BY id DESC"
        ).fetchall()
    return [dict(r) for r in rows]


def get_lead_count_db() -> int:
    with _conn() as con:
        return con.execute("SELECT COUNT(*) FROM leads").fetchone()[0]
