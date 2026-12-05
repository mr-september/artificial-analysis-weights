"""Kept for compatibility: the leaderboard layout changed in November 2026 and scraping now lives in scrape_all.py,
which also writes data/aa_open.json and data/aa_closed.json."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import scrape_all  # noqa: E402

fetch, flight_text = scrape_all.fetch, scrape_all.flight_text

if __name__ == "__main__":
    scrape_all.main()
