"""
Zachicom Live Dashboard — fully standalone.

Run independently (scraper does NOT need to restart):
    python dashboard.py

Syncs data/leads_log.csv → SQLite every 5 s so the already-running scraper
keeps feeding the dashboard automatically.

GET  /          → Pretty live table (auto-refreshes every 5 s via JS)
GET  /api/leads → JSON array, newest first — point your real dashboard here
"""

import csv
import io
import logging
import os
import threading
import time

from flask import Flask, jsonify, Response

# ---------------------------------------------------------------------------
# Paths (inline so this file is runnable without importing anything local)
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR  = os.path.join(BASE_DIR, "data")
DB_PATH   = os.path.join(DATA_DIR, "leads.db")
CSV_PATH  = os.path.join(DATA_DIR, "leads_log.csv")

# Display-header → internal DB column name
HEADER_TO_KEY = {
    "Company Name":           "company_name",
    "Phone Number":           "phone",
    "Email":                  "company_email",
    "Est. Employee Count":    "employee_count",
    "Est. Crew Count":        "estimated_crew_count",
    "Est. Monthly Profit ($)":"estimated_monthly_profit",
    "Est. Annual Profit ($)": "estimated_annual_profit",
    "Location / Address":     "address",
    "Contractor Type":        "contractor_type",
    "Services Offered":       "services",
    "Website":                "website",
    "Current Software":       "current_software",
    "Google Profile Status":  "google_business_status",
    "Google Review Score":    "google_rating",
    "Google Review Count":    "google_review_count",
    "Owner Name":             "owner_name",
    "Owner Phone":            "owner_phone",
    "Owner Email":            "owner_email",
    "Lead Quality (1–10)": "lead_quality",
}

DB_FIELDS = list(HEADER_TO_KEY.values())

DASHBOARD_PORT = 5056

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("dashboard")
logging.getLogger("werkzeug").setLevel(logging.ERROR)

# ---------------------------------------------------------------------------
# SQLite helpers (inline — no dependency on db.py so this runs standalone)
# ---------------------------------------------------------------------------
import sqlite3

def _db():
    os.makedirs(DATA_DIR, exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con

def init_db():
    cols = ", ".join(f'"{f}" TEXT' for f in DB_FIELDS)
    with _db() as con:
        con.execute(f"""
            CREATE TABLE IF NOT EXISTS leads (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                scraped_at TEXT DEFAULT (datetime('now','localtime')),
                {cols},
                UNIQUE(company_name, address)
            )
        """)

def _insert(lead: dict):
    ph  = ", ".join("?" for _ in DB_FIELDS)
    cls = ", ".join(f'"{f}"' for f in DB_FIELDS)
    vals = [str(lead.get(f) or "") for f in DB_FIELDS]
    with _db() as con:
        con.execute(f"INSERT OR IGNORE INTO leads ({cls}) VALUES ({ph})", vals)

def get_all():
    cols = ", ".join(f'"{f}"' for f in DB_FIELDS)
    with _db() as con:
        rows = con.execute(
            f"SELECT scraped_at, {cols} FROM leads ORDER BY id DESC"
        ).fetchall()
    return [dict(r) for r in rows]

# ---------------------------------------------------------------------------
# CSV → DB sync (runs on startup + every 5 s in background)
# ---------------------------------------------------------------------------
_csv_lines_seen = 0

def sync_csv():
    global _csv_lines_seen
    if not os.path.exists(CSV_PATH):
        return
    with open(CSV_PATH, newline="", encoding="utf-8") as f:
        raw = f.readlines()

    total = len(raw)
    if total <= _csv_lines_seen:
        return  # nothing new

    # On first call read everything; after that only new tail lines
    start = 1 if _csv_lines_seen == 0 else _csv_lines_seen
    new_lines = [raw[0]] + raw[start:]  # keep header for DictReader

    reader = csv.DictReader(io.StringIO("".join(new_lines)))
    inserted = 0
    for row in reader:
        lead = {}
        for hdr, val in row.items():
            key = HEADER_TO_KEY.get(hdr.strip())
            if key:
                lead[key] = val
        if lead.get("company_name"):
            _insert(lead)
            inserted += 1

    _csv_lines_seen = total
    if inserted:
        logger.info(f"Synced {inserted} lead(s) from CSV → DB ({total - 1} total rows in CSV)")

def _sync_loop():
    while True:
        time.sleep(5)
        try:
            sync_csv()
        except Exception as e:
            logger.warning(f"CSV sync error: {e}")

# ---------------------------------------------------------------------------
# Flask app
# ---------------------------------------------------------------------------
app = Flask(__name__)

_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Zachicom Leads — Live Feed</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --green:#2E7D32; --green-light:#43A047; --green-pale:#E8F5E9;
    --bg:#F4F6F4; --surface:#fff; --border:#E0E0E0;
    --text:#212121; --muted:#757575;
    --hot:#C8E6C9; --warm:#FFF9C4; --cool:#FFE0B2; --cold:#FFCDD2;
    --r:8px;
  }
  body { font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
         font-size:13px; background:var(--bg); color:var(--text);
         min-height:100vh; display:flex; flex-direction:column; }

  /* header */
  header { background:var(--green); color:#fff; padding:0 24px; height:56px;
           display:flex; align-items:center; gap:16px; flex-shrink:0;
           box-shadow:0 2px 6px rgba(0,0,0,.2); position:sticky; top:0; z-index:100; }
  .logo { width:30px; height:30px; background:rgba(255,255,255,.2); border-radius:6px;
          display:flex; align-items:center; justify-content:center;
          font-size:15px; font-weight:800; }
  header h1 { font-size:15px; font-weight:600; flex:1; }
  .stats { display:flex; gap:24px; }
  .stat { text-align:center; }
  .stat-val { font-size:18px; font-weight:700; line-height:1; }
  .stat-lbl { font-size:10px; opacity:.7; margin-top:2px; text-transform:uppercase; letter-spacing:.5px; }
  .pulse { width:8px; height:8px; border-radius:50%; background:#69F0AE;
           box-shadow:0 0 0 0 rgba(105,240,174,.6); animation:pulse 2s infinite; }
  @keyframes pulse {
    0%  { box-shadow:0 0 0 0   rgba(105,240,174,.6); }
    70% { box-shadow:0 0 0 8px rgba(105,240,174,0);  }
    100%{ box-shadow:0 0 0 0   rgba(105,240,174,0);  }
  }
  .api-link { color:rgba(255,255,255,.8); font-size:11px; text-decoration:none;
              border:1px solid rgba(255,255,255,.35); padding:4px 10px;
              border-radius:20px; transition:background .15s; }
  .api-link:hover { background:rgba(255,255,255,.15); color:#fff; }

  /* toolbar */
  .toolbar { padding:12px 24px; display:flex; gap:10px; align-items:center;
             flex-wrap:wrap; flex-shrink:0; }
  .toolbar input[type=search] { padding:7px 12px; border:1px solid var(--border);
    border-radius:var(--r); font-size:13px; outline:none;
    background:var(--surface); width:280px; transition:border-color .15s; }
  .toolbar input[type=search]:focus { border-color:var(--green); }
  .toolbar label { font-size:12px; color:var(--muted); display:flex; align-items:center; gap:6px; }
  .toolbar input[type=number] { width:52px; padding:6px 8px; border:1px solid var(--border);
    border-radius:var(--r); font-size:13px; outline:none; background:var(--surface); }
  .toolbar input[type=number]:focus { border-color:var(--green); }
  .last-upd { margin-left:auto; font-size:11px; color:var(--muted); }

  /* table */
  .table-wrap { flex:1; overflow-x:auto; padding:0 24px 24px; }
  table { width:100%; border-collapse:separate; border-spacing:0;
          background:var(--surface); border-radius:var(--r); overflow:hidden;
          box-shadow:0 1px 4px rgba(0,0,0,.08); }
  thead th { background:var(--green); color:#fff; padding:10px 14px;
             text-align:left; white-space:nowrap; font-size:11px;
             font-weight:600; letter-spacing:.4px; text-transform:uppercase;
             border-bottom:2px solid var(--green-light);
             cursor:pointer; user-select:none; }
  thead th:hover { background:var(--green-light); }
  .sort-icon { margin-left:4px; opacity:.6; }
  th.asc  .sort-icon::after { content:"▲"; }
  th.desc .sort-icon::after { content:"▼"; }
  th:not(.asc):not(.desc) .sort-icon::after { content:"⇅"; }
  tbody tr:nth-child(even) td { background:#FAFAFA; }
  tbody tr:hover td { background:var(--green-pale) !important; }
  td { padding:9px 14px; border-bottom:1px solid var(--border);
       vertical-align:middle; white-space:nowrap;
       max-width:240px; overflow:hidden; text-overflow:ellipsis; }
  tbody tr:last-child td { border-bottom:none; }

  /* column classes */
  td.c-co   { font-weight:600; }
  td.c-ph, td.c-em { font-family:monospace; font-size:12px; color:#1565C0; }
  td.c-web  { color:#1565C0; }
  td.c-web a { color:inherit; text-decoration:none; }
  td.c-web a:hover { text-decoration:underline; }
  td.c-addr { color:var(--muted); }
  td.c-time { color:var(--muted); font-size:11px; }

  /* quality badge */
  .qb { display:inline-flex; align-items:center; justify-content:center;
        width:28px; height:28px; border-radius:50%; font-weight:700; font-size:12px; }
  .q-hot  { background:var(--hot);  color:#1B5E20; }
  .q-warm { background:var(--warm); color:#827717; }
  .q-cool { background:var(--cool); color:#E65100; }
  .q-cold { background:var(--cold); color:#B71C1C; }

  /* empty */
  .empty { display:none; padding:60px; text-align:center; color:var(--muted); }
  .empty-icon { font-size:40px; margin-bottom:12px; }
  .empty h2 { font-size:16px; margin-bottom:6px; color:var(--text); }

  ::-webkit-scrollbar { width:6px; height:6px; }
  ::-webkit-scrollbar-thumb { background:#ccc; border-radius:3px; }
</style>
</head>
<body>

<header>
  <div class="logo">Z</div>
  <h1>Zachicom Lead Scraper &mdash; Live Feed</h1>
  <div class="stats">
    <div class="stat"><div class="stat-val" id="s-total">—</div><div class="stat-lbl">Total</div></div>
    <div class="stat"><div class="stat-val" id="s-hot">—</div><div class="stat-lbl">Hot (8+)</div></div>
    <div class="stat"><div class="stat-val" id="s-avg">—</div><div class="stat-lbl">Avg Score</div></div>
  </div>
  <div class="pulse"></div>
  <a class="api-link" href="/api/leads" target="_blank">JSON API ↗</a>
</header>

<div class="toolbar">
  <input id="srch" type="search" placeholder="Search company, city, services…" oninput="filter()">
  <label>Min score: <input id="minq" type="number" min="1" max="10" value="1" oninput="filter()"></label>
  <span class="last-upd" id="upd"></span>
</div>

<div class="table-wrap">
  <table id="tbl" style="display:none">
    <thead><tr id="hdr"></tr></thead>
    <tbody id="body"></tbody>
  </table>
  <div class="empty" id="empty">
    <div class="empty-icon">🌿</div>
    <h2>No leads yet</h2>
    <p>The scraper will populate this table as it runs.</p>
  </div>
</div>

<script>
const COLS = [
  { k:'scraped_at',               label:'Scraped At',       cls:'c-time' },
  { k:'company_name',             label:'Company',          cls:'c-co'   },
  { k:'phone',                    label:'Phone',            cls:'c-ph'   },
  { k:'company_email',            label:'Email',            cls:'c-em'   },
  { k:'employee_count',           label:'Employees',        cls:''       },
  { k:'estimated_crew_count',     label:'Crew',             cls:''       },
  { k:'estimated_monthly_profit', label:'Mo. Profit',       cls:''       },
  { k:'estimated_annual_profit',  label:'Yr. Profit',       cls:''       },
  { k:'address',                  label:'Address',          cls:'c-addr' },
  { k:'contractor_type',          label:'Type',             cls:''       },
  { k:'services',                 label:'Services',         cls:''       },
  { k:'website',                  label:'Website',          cls:'c-web'  },
  { k:'current_software',         label:'Software',         cls:''       },
  { k:'google_business_status',   label:'Google Status',    cls:''       },
  { k:'google_rating',            label:'Rating',           cls:''       },
  { k:'google_review_count',      label:'Reviews',          cls:''       },
  { k:'owner_name',               label:'Owner',            cls:''       },
  { k:'owner_phone',              label:'Owner Phone',      cls:'c-ph'   },
  { k:'owner_email',              label:'Owner Email',      cls:'c-em'   },
  { k:'lead_quality',             label:'Score',            cls:''       },
];

let all = [], sortK = null, sortD = 1;

function qClass(v) {
  const n = parseInt(v, 10);
  if (n >= 8) return 'q-hot';
  if (n >= 6) return 'q-warm';
  if (n >= 4) return 'q-cool';
  return 'q-cold';
}
function money(v) {
  const n = parseFloat(v);
  return isNaN(n) ? (v||'') : '$' + n.toLocaleString('en-US',{maximumFractionDigits:0});
}
function fmtTime(v) {
  if (!v) return '';
  try { return new Date(v.replace(' ','T')).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}); }
  catch { return v; }
}
function cell(col, v) {
  if (!v && v !== 0) return '';
  if (col.k === 'lead_quality') return `<span class="qb ${qClass(v)}">${v}</span>`;
  if (col.k === 'website') {
    const h = v.startsWith('http') ? v : 'https://'+v;
    return `<a href="${h}" target="_blank" rel="noopener">${v.replace(/^https?:\/\//,'').replace(/\/$/,'')}</a>`;
  }
  if (col.k.includes('profit')) return money(v);
  if (col.k === 'scraped_at') return fmtTime(v);
  return String(v);
}

function buildHeader() {
  if (document.getElementById('hdr').children.length) return;
  COLS.forEach(col => {
    const th = document.createElement('th');
    th.innerHTML = `${col.label}<span class="sort-icon"></span>`;
    th.onclick = () => {
      sortD = (sortK === col.k) ? -sortD : 1;
      sortK = col.k;
      document.querySelectorAll('thead th').forEach(t => t.classList.remove('asc','desc'));
      th.classList.add(sortD === 1 ? 'asc' : 'desc');
      filter();
    };
    document.getElementById('hdr').appendChild(th);
  });
}

function filter() {
  const q    = document.getElementById('srch').value.toLowerCase();
  const minQ = parseInt(document.getElementById('minq').value, 10) || 1;
  let rows = all.filter(r => {
    if ((parseInt(r.lead_quality,10)||0) < minQ) return false;
    if (!q) return true;
    return COLS.some(c => (r[c.k]||'').toLowerCase().includes(q));
  });
  if (sortK) {
    rows.sort((a,b) => {
      const av = a[sortK]||'', bv = b[sortK]||'';
      const an = parseFloat(av), bn = parseFloat(bv);
      return (!isNaN(an)&&!isNaN(bn) ? an-bn : av.localeCompare(bv)) * sortD;
    });
  }
  render(rows);
}

function render(rows) {
  const tbl   = document.getElementById('tbl');
  const empty = document.getElementById('empty');
  const body  = document.getElementById('body');
  if (!rows.length) { tbl.style.display='none'; empty.style.display=''; return; }
  tbl.style.display=''; empty.style.display='none';
  body.innerHTML = '';
  rows.forEach(r => {
    const tr = document.createElement('tr');
    COLS.forEach(col => {
      const td = document.createElement('td');
      if (col.cls) td.className = col.cls;
      td.title = r[col.k] || '';
      td.innerHTML = cell(col, r[col.k]);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

function stats(rows) {
  const n   = rows.length;
  const hot = rows.filter(r => parseInt(r.lead_quality,10) >= 8).length;
  const avg = n ? (rows.reduce((s,r)=>s+(parseInt(r.lead_quality,10)||0),0)/n).toFixed(1) : '—';
  document.getElementById('s-total').textContent = n;
  document.getElementById('s-hot').textContent   = hot;
  document.getElementById('s-avg').textContent   = avg;
}

async function load() {
  try {
    const res = await fetch('/api/leads');
    if (!res.ok) throw new Error(res.status);
    all = await res.json();
    buildHeader();
    stats(all);
    filter();
    document.getElementById('upd').textContent =
      'Updated ' + new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',second:'2-digit'});
  } catch(e) {
    document.getElementById('upd').textContent = 'Fetch error — retrying…';
  }
}

load();
setInterval(load, 5000);
</script>
</body>
</html>"""


@app.route("/")
def index():
    return Response(_HTML, mimetype="text/html")


@app.route("/api/leads")
def api_leads():
    return jsonify(get_all())


# ---------------------------------------------------------------------------
# Background CSV → DB sync thread
# ---------------------------------------------------------------------------
def _start_sync_thread():
    t = threading.Thread(target=_sync_loop, daemon=True, name="csv-sync")
    t.start()


# ---------------------------------------------------------------------------
# Entry points
# ---------------------------------------------------------------------------
def start_dashboard():
    """Called from main.py — starts sync + Flask in background threads."""
    init_db()
    sync_csv()
    _start_sync_thread()
    t = threading.Thread(
        target=lambda: app.run(host="0.0.0.0", port=DASHBOARD_PORT, debug=False, use_reloader=False),
        daemon=True,
        name="dashboard",
    )
    t.start()
    logger.info(f"Dashboard → http://localhost:{DASHBOARD_PORT}  |  /api/leads for JSON")


if __name__ == "__main__":
    # Standalone: python dashboard.py
    logger.info("Starting Zachicom dashboard (standalone)…")
    init_db()
    sync_csv()
    logger.info(f"DB synced from CSV. Starting server on http://localhost:{DASHBOARD_PORT}")
    _start_sync_thread()
    app.run(host="0.0.0.0", port=DASHBOARD_PORT, debug=False)
