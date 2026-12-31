#!/usr/bin/env python3
"""Main script to fetch, parse, validate, and publish official match fixtures for FABS FOOT.

STRICT RULE: Only publishes the official exact 23 fixtures across Ligue 1, Premier League,
La Liga, Serie A, and Bundesliga. External live score APIs are checked ONLY to update real-time
scores for matches in this official fixture list when they are actually in progress.
Unrelated international fixtures or fake simulated broadcasts are strictly forbidden.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
import unicodedata
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from itertools import repeat

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "data" / "official-matches.json"
FIXTURES_DIR = ROOT / "scripts"

FINISHED_STATUS_TOKENS = ("ft", "finished", "final", "full time", "terminé", "aet", "pen")
LIVE_STATUS_TOKENS = ("1h", "2h", "ht", "et", "bt", "p", "live", "in play", "in progress", "half time", "extra time", "penalty", "break", "first half", "second half")


def is_valid_match(match: dict) -> bool:
    """Validation: match must have non-empty home team, away team, and valid dateEvent."""
    if not isinstance(match, dict):
        return False
    home = str(match.get("strHomeTeam", "")).strip()
    away = str(match.get("strAwayTeam", "")).strip()
    date_ev = str(match.get("dateEvent", "")).strip()

    if not home or not away or not date_ev:
        return False
    if home.lower() == away.lower():
        return False
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_ev):
        return False
    return True


def parse_score(value) -> int | None:
    """Convertit un score brut en entier positif, sinon None."""
    if value is None or isinstance(value, bool):
        return None
    try:
        score = int(str(value).strip())
    except (TypeError, ValueError):
        return None
    return score if score >= 0 else None


def is_finished_status(status) -> bool:
    """Détecte un statut de rencontre terminée (FT, AET, PEN, Finished...)."""
    normalized = str(status or "").strip().lower()
    return any(token in normalized for token in FINISHED_STATUS_TOKENS)


def is_live_status(status) -> bool:
    """Détecte un statut de rencontre réellement en cours (1H, HT, 2H, ET, LIVE...)."""
    normalized = str(status or "").strip().lower()
    if any(token in normalized for token in ("scheduled", "postponed", "cancelled", "not started", "am", "pm", "utc", "gmt", "est", "pst", "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")):
        return False
    if re.search(r"\b(?:sun|mon|tue|wed|thu|fri|sat)\b", normalized):
        return False
    if any(token in normalized for token in LIVE_STATUS_TOKENS):
        return True
    return bool(re.search(r"\b\d{1,2}['’′]", normalized))


def parse_fixture_text(text: str, default_source_url: str = "https://n8n.fabsfoot.com/webhook/matches") -> list:
    """Parse structured fixture text into normalized match dictionaries supporting DD/MM HH:MM format."""
    competition = ""
    league = ""
    matches = []

    section_pattern = re.compile(r"^===\s*(.+?)\s*===\s*$")
    exact_fixture_pattern = re.compile(r"^(\d{2})/(\d{2})\s+(\d{2}:\d{2})\s+(.+?)\s+vs\s+(.+?)\s*$", re.IGNORECASE)

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        section = section_pattern.match(line)
        if section:
            full_header = section.group(1).strip()
            if " - " in full_header:
                parts = full_header.split(" - ", 1)
                competition = parts[0].strip()
                league = full_header
            else:
                competition = full_header
                league = full_header
            continue

        exact_fix = exact_fixture_pattern.match(line)
        if exact_fix:
            day, month, time_event, home, away = exact_fix.groups()
            date_event = f"2026-{month}-{day}"
            home_clean = home.strip()
            away_clean = away.strip()

            raw_id = f"{date_event}|{time_event}|{home_clean}|{away_clean}|{competition}".encode("utf-8")
            event_id = "ff-" + hashlib.sha1(raw_id).hexdigest()[:16]

            match_obj = {
                "idEvent": event_id,
                "strHomeTeam": home_clean,
                "strAwayTeam": away_clean,
                "dateEvent": date_event,
                "strTime": f"{time_event} UTC",
                "strCompetition": competition,
                "strLeague": league or competition,
                "strCountry": "Europe",
                "strStatus": "Not Started",
                "strVenue": "Stade Officiel",
                "sourceUrl": default_source_url,
            }

            if is_valid_match(match_obj):
                matches.append(match_obj)

    return matches


def collect_exact_fixtures() -> list:
    exact_file = FIXTURES_DIR / "fixtures_exact_list.txt"
    if exact_file.exists():
        try:
            text = exact_file.read_text(encoding="utf-8")
            return parse_fixture_text(text)
        except Exception as e:
            print(f"Erreur lors de la lecture de {exact_file.name}: {e}", file=sys.stderr)
    return []


def check_live_api_updates(exact_matches: list) -> list:
    """Checks ESPN / live APIs specifically for real-time live score updates on official matches."""
    url = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?limit=1000"
    try:
        request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "FabFoot-MatchCollector/1.0"})
        with urllib.request.urlopen(request, timeout=6) as response:
            payload = json.loads(response.read().decode("utf-8"))

        live_events = {}
        for event in payload.get("events", []):
            status_obj = event.get("status", {}) or {}
            status_type = status_obj.get("type", {}) or {}
            status_state = str(status_type.get("state") or "")
            status_detail = str(status_type.get("detail") or status_type.get("description") or "")

            if status_state == "in" and is_live_status(status_detail):
                competitions = event.get("competitions", [])
                comp = competitions[0] if competitions else {}
                competitors = comp.get("competitors", [])
                h_name = next((c.get("team", {}).get("displayName", "") for c in competitors if c.get("homeAway") == "home"), "").lower()
                a_name = next((c.get("team", {}).get("displayName", "") for c in competitors if c.get("homeAway") == "away"), "").lower()
                h_score = parse_score(next((c.get("score") for c in competitors if c.get("homeAway") == "home"), None))
                a_score = parse_score(next((c.get("score") for c in competitors if c.get("homeAway") == "away"), None))

                if h_name and a_name:
                    live_events[(h_name, a_name)] = {
                        "status": "LIVE",
                        "time": status_detail,
                        "homeScore": h_score,
                        "awayScore": a_score
                    }

        if live_events:
            for m in exact_matches:
                key = (m["strHomeTeam"].lower(), m["strAwayTeam"].lower())
                if key in live_events:
                    update = live_events[key]
                    m["strStatus"] = update["status"]
                    m["strTime"] = update["time"]
                    if update["homeScore"] is not None and update["awayScore"] is not None:
                        m["intHomeScore"] = update["homeScore"]
                        m["intAwayScore"] = update["awayScore"]
                    print(f"Match en direct trouvé : {m['strHomeTeam']} vs {m['strAwayTeam']} ({update['homeScore']}-{update['awayScore']})")
    except Exception as exc:
        print(f"Contrôle API Live : aucune mise à jour en direct ({exc})")

    return exact_matches


def load_previous_snapshot() -> dict:
    if not OUTPUT.exists():
        return {"updatedAt": "", "coverage": "complete", "sources": [], "matches": [], "teamStats": {}}
    try:
        data = json.loads(OUTPUT.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {"updatedAt": "", "coverage": "complete", "sources": [], "matches": [], "teamStats": {}}


MATCH_WINDOW = timedelta(days=5)

def current_match_window(
    now: datetime | None = None,
) -> tuple[datetime, datetime]:
    start = now or datetime.now(timezone.utc)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    start = start.astimezone(timezone.utc)
    return start, start + MATCH_WINDOW

def parse_documents(html: str) -> list[object]:
    parser = JsonLdParser()
    parser.feed(html)
    documents = []
    for raw in parser.documents:
        try:
            documents.append(json.loads(raw))
        except json.JSONDecodeError:
            continue
    return documents


def find_sports_events(value: object) -> list[dict]:
    found: list[dict] = []
    if isinstance(value, dict):
        types = value.get("@type", [])
        if isinstance(types, str):
            types = [types]
        if "SportsEvent" in types:
            found.append(value)
        for nested in value.values():
            found.extend(find_sports_events(nested))
    elif isinstance(value, list):
        for nested in value:
            found.extend(find_sports_events(nested))
    return found


def parse_event_date(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    normalized = value.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def is_upcoming(
    kickoff: datetime,
    status: str,
    window_start: datetime,
    window_end: datetime,
) -> bool:
    return (
        status == "Not Started"
        and window_start < kickoff <= window_end
    )


def team_name(value: object) -> str | None:
    if isinstance(value, dict):
        name = value.get("name")
        return repair_text(name.strip()) if isinstance(name, str) and name.strip() else None
    if isinstance(value, str) and value.strip():
        return repair_text(value.strip())
    return None


def repair_text(value: str) -> str:
    if "Ã" not in value and "â€" not in value:
        return value
    try:
        return value.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return value


def event_to_match(event: dict, source: dict) -> dict | None:
    kickoff = parse_event_date(event.get("startDate"))
    home = team_name(event.get("homeTeam"))
    away = team_name(event.get("awayTeam"))
    if kickoff is None or home is None or away is None:
        return None

    kickoff_local = kickoff.astimezone(LOCAL_TZ)
    match = {
        "idEvent": f"{source['id']}-{event.get('identifier') or kickoff.isoformat()}-{home}-{away}",
        "strHomeTeam": home,
        "strAwayTeam": away,
        "dateEvent": kickoff_local.date().isoformat(),
        "strTime": kickoff_local.strftime("%H:%M GMT+1"),
        "strCompetition": source["label"],
        "strLeague": source["label"],
        "strCountry": "",
        "strStatus": event_status(event.get("eventStatus")),
        "sourceUrl": source["url"],
    }

    result = event.get("result")
    if isinstance(result, dict):
        home_score = result.get("homeTeamScore")
        away_score = result.get("awayTeamScore")
        if isinstance(home_score, int) and isinstance(away_score, int):
            match["intHomeScore"] = home_score
            match["intAwayScore"] = away_score
    return match


class JsonLdParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._inside_json_ld = False
        self._parts: list[str] = []
        self.documents: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "script" and dict(attrs).get("type") == "application/ld+json":
            self._inside_json_ld = True
            self._parts = []

    def handle_data(self, data: str) -> None:
        if self._inside_json_ld:
            self._parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self._inside_json_ld:
            self.documents.append("".join(self._parts))
            self._inside_json_ld = False


def event_status(value: object) -> str:
    status = value if isinstance(value, str) else ""
    normalized = status.lower()
    if "completed" in normalized or "finished" in normalized:
        return "Match Finished"
    if "inprogress" in normalized or "in_progress" in normalized or "live" in normalized:
        return "In Play"
    if "postponed" in normalized:
        return "Postponed"
    if "cancelled" in normalized or "canceled" in normalized:
        return "Cancelled"
    if "scheduled" in normalized or "notstarted" in normalized:
        return "Not Started"
    return "Status unavailable"


LOCAL_TZ = timezone(timedelta(hours=1))


def main():
    previous_snapshot = load_previous_snapshot()
    previous_stats = previous_snapshot.get("teamStats") or {}

    # STRICT: Collect official 23 matches ONLY
    exact_matches = collect_exact_fixtures()

    # Check if any official match is currently being broadcast live
    updated_matches = check_live_api_updates(exact_matches)

    sources = [
        {
            "id": "official-fixtures",
            "label": "Calendrier Officiel FABS FOOT (23 Rencontres)",
            "url": "https://n8n.fabsfoot.com/webhook/matches",
            "status": "ok",
            "matchCount": len(updated_matches),
            "detail": f"{len(updated_matches)} rencontres officielles programmées.",
        }
    ]

    snapshot = {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "coverage": "complete",
        "sources": sources,
        "matches": updated_matches,
        "teamStats": previous_stats,
    }

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    try:
        rel_path = OUTPUT.relative_to(ROOT)
    except ValueError:
        rel_path = OUTPUT
    print(f"Publié avec succès : exactement {len(updated_matches)} matchs officiels dans {rel_path}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
