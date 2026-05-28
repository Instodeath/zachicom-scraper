#!/usr/bin/env python3
"""
CLI wrapper around ScrapeGraphAI SmartScraperGraph for landscaping lead enrichment.
Reads URL from argv[1], prints JSON to stdout. Errors go to stderr with non-zero exit.
"""
from __future__ import annotations

import json
import os
import sys


LANDSCAPING_PROMPT = """Extract landscaping business lead data from this webpage as JSON with these fields:
- company_description (string, brief)
- services (array of strings, e.g. lawn mowing, hardscape, irrigation)
- focus_type (one of: residential, commercial, both, unknown)
- crew_type (one of: single_crew, multi_crew, unknown)
- owner_name (string or null)
- owner_email (string or null)
- owner_phone (string or null)
- field_software (array of strings: any mentioned software like Jobber, LMN, Aspire, Service Autopilot, QuickBooks, etc.)
- raw_summary (string, 1-3 sentences about the business)
Use null for unknown fields. Return only valid JSON matching this structure."""


def build_graph_config() -> dict:
    model = os.environ.get("SCRAPEGRAPH_LLM_MODEL", "openai/gpt-4o-mini")
    api_key = os.environ.get("OPENAI_API_KEY") or os.environ.get("SCRAPEGRAPH_LLM_API_KEY")
    base_url = os.environ.get("SCRAPEGRAPH_LLM_BASE_URL")

    llm: dict = {"model": model, "temperature": 0}
    if api_key:
        llm["api_key"] = api_key
    if base_url:
        llm["base_url"] = base_url

    config: dict = {
        "llm": llm,
        "verbose": os.environ.get("SCRAPEGRAPH_VERBOSE", "").lower() in ("1", "true", "yes"),
        "headless": os.environ.get("SCRAPEGRAPH_HEADLESS", "true").lower() in ("1", "true", "yes"),
    }

    if os.environ.get("SCRAPEGRAPHAI_TELEMETRY_ENABLED", "false").lower() in ("0", "false", "no"):
        os.environ["SCRAPEGRAPHAI_TELEMETRY_ENABLED"] = "false"

    return config


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: scrape_website.py <url>", file=sys.stderr)
        return 2

    url = sys.argv[1].strip()
    if not url:
        print("URL is required", file=sys.stderr)
        return 2

    try:
        from scrapegraphai.graphs import SmartScraperGraph
    except ImportError as e:
        print(f"scrapegraphai not installed: {e}", file=sys.stderr)
        return 1

    config = build_graph_config()
    if not config["llm"].get("api_key") and config["llm"]["model"].startswith("openai/"):
        print(
            "OPENAI_API_KEY or SCRAPEGRAPH_LLM_API_KEY required for OpenAI models",
            file=sys.stderr,
        )
        return 1

    try:
        graph = SmartScraperGraph(
            prompt=LANDSCAPING_PROMPT,
            source=url,
            config=config,
        )
        result = graph.run()
        print(json.dumps({"ok": True, "url": url, "data": result}))
        return 0
    except Exception as e:
        print(json.dumps({"ok": False, "url": url, "error": str(e)}), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
