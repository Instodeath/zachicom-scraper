"""
xlsx storage layer — append-only, with dedup on (company_name + address).
Uses Zachicom brand green (#2E7D32) for the header row.
"""

import csv
import os
import logging
from typing import Dict, Any, List

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from config import LEADS_FILE, LEADS_LOG_CSV, DATA_DIR
from scorer import estimate_profit, estimate_crew_count
from db import init_db, insert_lead

logger = logging.getLogger(__name__)

# Column definitions — (internal_key, display_header)
# Order matches the schema in lead-scraper-design.md exactly.
COLUMNS: List[tuple] = [
    ("company_name",             "Company Name"),
    ("phone",                    "Phone Number"),
    ("company_email",            "Email"),
    ("employee_count",           "Est. Employee Count"),
    ("estimated_crew_count",     "Est. Crew Count"),
    ("estimated_monthly_profit", "Est. Monthly Profit ($)"),
    ("estimated_annual_profit",  "Est. Annual Profit ($)"),
    ("address",                  "Location / Address"),
    ("contractor_type",          "Contractor Type"),
    ("services",                 "Services Offered"),
    ("website",                  "Website"),
    ("current_software",         "Current Software"),
    ("google_business_status",   "Google Profile Status"),
    ("google_rating",            "Google Review Score"),
    ("google_review_count",      "Google Review Count"),
    ("owner_name",               "Owner Name"),
    ("owner_phone",              "Owner Phone"),
    ("owner_email",              "Owner Email"),
    ("lead_quality",             "Lead Quality (1–10)"),
]

# Zachicom brand green
BRAND_GREEN = "2E7D32"
LIGHT_GREEN = "E8F5E9"

THIN_BORDER = Border(
    left=Side(style="thin", color="CCCCCC"),
    right=Side(style="thin", color="CCCCCC"),
    bottom=Side(style="thin", color="CCCCCC"),
)


def _format_services(val) -> str:
    if isinstance(val, list):
        return ", ".join(str(s) for s in val if s)
    return str(val) if val is not None else ""


def _format_value(key: str, val) -> Any:
    """Clean a field value for writing to xlsx."""
    if val is None:
        return ""
    if key == "services" and isinstance(val, list):
        return _format_services(val)
    if isinstance(val, list):
        return ", ".join(str(x) for x in val if x)
    if isinstance(val, bool):
        return "Yes" if val else "No"
    return val


def _create_workbook() -> openpyxl.Workbook:
    """Create a fresh workbook with styled headers."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Leads"

    header_font = Font(name="Calibri", bold=True, color="FFFFFF", size=11)
    header_fill = PatternFill(start_color=BRAND_GREEN, end_color=BRAND_GREEN, fill_type="solid")
    header_align = Alignment(horizontal="center", vertical="center", wrap_text=False)

    for col_idx, (_, header) in enumerate(COLUMNS, start=1):
        cell = ws.cell(row=1, column=col_idx, value=header)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = header_align
        cell.border = THIN_BORDER

    ws.row_dimensions[1].height = 22
    ws.freeze_panes = "A2"
    _apply_column_widths(ws)

    return wb


def _apply_column_widths(ws):
    widths = {
        1: 30,   # Company Name
        2: 18,   # Phone
        3: 32,   # Email
        4: 16,   # Employee Count
        5: 14,   # Crew Count
        6: 22,   # Monthly Profit
        7: 22,   # Annual Profit
        8: 38,   # Address
        9: 16,   # Contractor Type
        10: 50,  # Services
        11: 34,  # Website
        12: 18,  # Current Software
        13: 22,  # Google Profile Status
        14: 18,  # Google Review Score
        15: 18,  # Google Review Count
        16: 26,  # Owner Name
        17: 20,  # Owner Phone
        18: 32,  # Owner Email
        19: 16,  # Lead Quality
    }
    for col_idx, width in widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = width


def _load_or_create() -> openpyxl.Workbook:
    os.makedirs(DATA_DIR, exist_ok=True)
    if os.path.exists(LEADS_FILE):
        return openpyxl.load_workbook(LEADS_FILE)
    wb = _create_workbook()
    wb.save(LEADS_FILE)
    return wb


def _get_existing_keys(ws) -> set:
    """Return set of (normalized_name, normalized_address) for dedup."""
    keys = set()
    for row in ws.iter_rows(min_row=2, values_only=True):
        name = str(row[0] or "").lower().strip()
        address = str(row[7] or "").lower().strip()
        if name:
            keys.add((name, address))
    return keys


def _style_data_row(ws, row_num: int, lead_quality: int):
    """Apply alternating row color and lead quality color coding."""
    # Alternating row background
    bg_color = "FFFFFF" if row_num % 2 == 0 else "F9F9F9"

    # Lead quality color for the last column
    if lead_quality >= 8:
        quality_color = "C8E6C9"   # green — hot lead
    elif lead_quality >= 6:
        quality_color = "FFF9C4"   # yellow — warm
    elif lead_quality >= 4:
        quality_color = "FFE0B2"   # orange — cool
    else:
        quality_color = "FFCDD2"   # red — low priority

    for col_idx in range(1, len(COLUMNS) + 1):
        cell = ws.cell(row=row_num, column=col_idx)
        cell.border = THIN_BORDER
        if col_idx == len(COLUMNS):  # Lead quality column
            cell.fill = PatternFill(start_color=quality_color, end_color=quality_color, fill_type="solid")
            cell.font = Font(bold=True)
            cell.alignment = Alignment(horizontal="center")
        else:
            cell.fill = PatternFill(start_color=bg_color, end_color=bg_color, fill_type="solid")
            cell.alignment = Alignment(vertical="top", wrap_text=False)


def _ensure_csv_header():
    """Write the CSV header if the file doesn't exist yet."""
    if not os.path.exists(LEADS_LOG_CSV):
        with open(LEADS_LOG_CSV, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([header for _, header in COLUMNS])


def _append_csv_row(row_data: list):
    """Append one data row to the live CSV log."""
    with open(LEADS_LOG_CSV, "a", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(row_data)


def save_leads(leads: List[Dict[str, Any]]) -> int:
    """
    Append new leads to leads.xlsx, leads_log.csv, and leads.db, skipping duplicates.
    Returns the number of rows actually added.
    """
    init_db()
    wb = _load_or_create()
    ws = wb.active
    existing = _get_existing_keys(ws)
    _ensure_csv_header()
    added = 0

    for lead in leads:
        name = str(lead.get("company_name") or "").lower().strip()
        address = str(lead.get("address") or "").lower().strip()

        if not name:
            continue
        if (name, address) in existing:
            logger.debug(f"Duplicate skipped: {lead.get('company_name')}")
            continue

        # Compute derived fields
        monthly_profit, annual_profit = estimate_profit(lead)
        lead["estimated_monthly_profit"] = monthly_profit
        lead["estimated_annual_profit"] = annual_profit

        if not lead.get("estimated_crew_count"):
            lead["estimated_crew_count"] = estimate_crew_count(lead)

        # Build row
        row_data = [_format_value(key, lead.get(key)) for key, _ in COLUMNS]
        ws.append(row_data)

        row_num = ws.max_row
        lead_quality = lead.get("lead_quality") or 5
        _style_data_row(ws, row_num, int(lead_quality))

        # Mirror to CSV log immediately so tail -f picks it up
        _append_csv_row(row_data)

        # Write to SQLite so the dashboard has live data
        insert_lead(lead)

        existing.add((name, address))
        added += 1

    if added > 0:
        wb.save(LEADS_FILE)
        logger.info(f"Saved {added} new leads → {LEADS_FILE}")
        logger.info(f"CSV log updated → {LEADS_LOG_CSV}")

    return added


def get_lead_count() -> int:
    if not os.path.exists(LEADS_FILE):
        return 0
    try:
        wb = openpyxl.load_workbook(LEADS_FILE, read_only=True)
        ws = wb.active
        return max(0, ws.max_row - 1)  # subtract header row
    except Exception:
        return 0
