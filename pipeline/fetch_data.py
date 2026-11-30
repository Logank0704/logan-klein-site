"""Download NBA box scores and the schedule from the public hoopR-nba-data repository (ESPN data, updated daily).

Season numbers follow hoopR: 2026 = the 2025-26 season, 2027 = the 2026-27 season.
Usage: python3 pipeline/fetch_data.py
"""
import os, sys, urllib.request
from pathlib import Path

BASE = "https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-data/main/nba"
RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
FILES = {
    "player_box_2026.parquet": f"{BASE}/player_box/parquet/player_box_2026.parquet",
    "player_box_2027.parquet": f"{BASE}/player_box/parquet/player_box_2027.parquet",
    "schedule_2027.parquet": f"{BASE}/schedules/parquet/nba_schedule_2027.parquet",
}


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        dest = RAW / name
        with urllib.request.urlopen(url, timeout=120) as r, open(dest, "wb") as f:
            f.write(r.read())
        print(f"{name}: {dest.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    sys.exit(main())
