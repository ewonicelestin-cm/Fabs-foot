#!/usr/bin/env python3
"""Convert a fixture batch received through n8n into the application snapshot."""

import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "data" / "official-matches.json"
DEFAULT_INPUT = ROOT / "scripts" / "fixtures_2026-11-24.txt"
N8N_URL = "https://n8n.fabsfoot.com/webhook/matches"
MONTHS = {
    "JANVIER": "01", "FEVRIER": "02", "MARS": "03", "AVRIL": "04",
    "MAI": "05", "JUIN": "06", "JUILLET": "07", "AOUT": "08",
    "SEPTEMBRE": "09", "OCTOBRE": "10", "NOVEMBRE": "11", "DECEMBRE": "12",
}


def parse_fixtures(text):
    competition = ""
    date_event = ""
    matches = []
    section_pattern = re.compile(r"^===\s*(.+?)\s*===\s*$")
    day_pattern = re.compile(r"^(LUNDI|MARDI|MERCREDI|JEUDI|VENDREDI|SAMEDI|DIMANCHE)\s+(\d{1,2})\s+([A-ZÀ-Ü]+)\s+(\d{4})$")
    fixture_pattern = re.compile(r"^(\d{2}:\d{2})\s+(.+?)\s+vs\s+(.+?)\s*$", re.IGNORECASE)

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        section = section_pattern.match(line)
        if section:
            competition = section.group(1)
            continue
        day = day_pattern.match(line)
        if day:
            month = MONTHS.get(day.group(3).upper())
            if not month:
                raise ValueError(f"Mois non reconnu : {day.group(3)}")
            date_event = f"{day.group(4)}-{month}-{int(day.group(2)):02d}"
            continue
        fixture = fixture_pattern.match(line)
        if fixture:
            if not competition or not date_event:
                raise ValueError(f"Ligne sans section ou date : {line}")
            time_event, home, away = fixture.groups()
            identity = f"{date_event}|{time_event}|{home}|{away}|{competition}".encode("utf-8")
            matches.append({
                "idEvent": "n8n-" + hashlib.sha1(identity).hexdigest()[:16],
                "strHomeTeam": home.strip(),
                "strAwayTeam": away.strip(),
                "dateEvent": date_event,
                "strTime": time_event,
                "strCompetition": competition,
                "strLeague": competition,
                "strCountry": "",
                "strStatus": "Not Started",
                "sourceUrl": N8N_URL,
            })
    return matches


def main():
    input_path = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_INPUT
    text = input_path.read_text(encoding="utf-8")
    matches = parse_fixtures(text)
    if not matches:
        print("Aucune rencontre valide détectée.", file=sys.stderr)
        return 2

    snapshot = {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "coverage": "complete",
        "sources": [{
            "id": "n8n-match-batch",
            "label": "n8n - calendrier officiel ou sites de paris",
            "url": N8N_URL,
            "status": "ok",
            "matchCount": len(matches),
            "detail": "Calendrier européen intégré via le lot n8n, sans clé API.",
        }],
        "matches": matches,
        "teamStats": {},
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Snapshot n8n actualisé : {len(matches)} rencontres.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
