#!/usr/bin/env python3
"""Refresh the static match snapshot from public, unauthenticated official sources."""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from itertools import repeat
from pathlib import Path

from match_source_registry import REFERENCE_REGISTRY

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "data" / "official-matches.json"
USER_AGENT = "FabFootOfficialSchedule/1.0 (+https://github.com/ewonicelestin-cm/Fabs-foot)"
LOCAL_TZ = timezone(timedelta(hours=1))
MATCH_WINDOW = timedelta(days=5)
MATCH_SOURCES = REFERENCE_REGISTRY["matchSources"]
OFFICIAL_PAGES = [
    {key: source[key] for key in ("id", "label", "url")}
    for source in MATCH_SOURCES
    if source["adapter"] == "sports-event-jsonld"
]
PREMIER_LEAGUE_SOURCE = next(
    {key: source[key] for key in ("id", "label", "url")}
    for source in MATCH_SOURCES
    if source["adapter"] == "premier-league-api"
)
UEFA_SOURCE_CONFIG = next(
    source for source in MATCH_SOURCES if source["adapter"] == "uefa-matches-api"
)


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


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=20) as response:
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}")
        return response.read()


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


def current_match_window(
    now: datetime | None = None,
) -> tuple[datetime, datetime]:
    start = now or datetime.now(timezone.utc)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    start = start.astimezone(timezone.utc)
    return start, start + MATCH_WINDOW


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


def collect_official_page(
    source: dict,
    window_start: datetime | None = None,
    window_end: datetime | None = None,
) -> tuple[list[dict], dict]:
    if window_start is None or window_end is None:
        window_start, window_end = current_match_window()
    try:
        html = fetch(source["url"]).decode("utf-8", "replace")
    except (OSError, urllib.error.URLError, RuntimeError) as error:
        return [], {**source, "status": "unavailable", "matchCount": 0, "detail": str(error)}

    matches = []
    valid_events = 0
    for document in parse_documents(html):
        for event in find_sports_events(document):
            match = event_to_match(event, source)
            if match:
                valid_events += 1
                kickoff = parse_event_date(event.get("startDate"))
                if (
                    kickoff is not None
                    and is_upcoming(
                        kickoff,
                        match["strStatus"],
                        window_start,
                        window_end,
                    )
                ):
                    matches.append(match)

    if valid_events:
        return matches, {**source, "status": "ok", "matchCount": len(matches)}
    return [], {
        **source,
        "status": "no_public_match_data",
        "matchCount": 0,
        "detail": "La page ne publie pas de matchs lisibles dans les données structurées.",
    }


def collect_premier_league(
    window_start: datetime | None = None,
    window_end: datetime | None = None,
) -> tuple[list[dict], dict, dict[str, dict]]:
    if window_start is None or window_end is None:
        window_start, window_end = current_match_window()
    source = PREMIER_LEAGUE_SOURCE
    try:
        seasons_url = "https://api.premierleague.com/football/competitions/1/compseasons?page=0&pageSize=10"
        seasons_data = json.loads(fetch(seasons_url))
        seasons = seasons_data.get("content", [])
        if not seasons:
            raise RuntimeError("Aucune saison publiée par le flux officiel.")
        season_id = int(seasons[0]["id"])

        fixtures_url = (
            "https://api.premierleague.com/football/fixtures?"
            + urllib.parse.urlencode(
                {"comp": 1, "compSeasons": season_id, "page": 0, "pageSize": 500}
            )
        )
        fixtures_data = json.loads(fetch(fixtures_url))
        raw_fixtures = fixtures_data.get("content", [])
        if not raw_fixtures:
            raise RuntimeError("Le flux officiel n’a renvoyé aucune rencontre.")
    except (KeyError, TypeError, ValueError, OSError, urllib.error.URLError, RuntimeError) as error:
        return [], {**source, "status": "unavailable", "matchCount": 0, "detail": str(error)}, {}

    all_matches = []
    results_by_team: dict[str, list[tuple[int, int, int]]] = {}
    for fixture in raw_fixtures:
        teams = fixture.get("teams", [])
        kickoff = fixture.get("kickoff", {})
        if len(teams) != 2 or not isinstance(kickoff.get("millis"), (int, float)):
            continue
        kickoff_date = datetime.fromtimestamp(kickoff["millis"] / 1000, timezone.utc)
        status = fixture.get("status", "")
        scores = [team.get("score") for team in teams]
        completed = status in {"C", "F", "FT", "AET", "PEN"}
        home, away = teams[0]["team"].get("name"), teams[1]["team"].get("name")
        if not home or not away:
            continue

        if completed and all(isinstance(score, (int, float)) for score in scores):
            home_score, away_score = int(scores[0]), int(scores[1])
            results_by_team.setdefault(home, []).append((kickoff["millis"], home_score, away_score))
            results_by_team.setdefault(away, []).append((kickoff["millis"], away_score, home_score))
        else:
            home_score = away_score = None

        kickoff_local = kickoff_date.astimezone(LOCAL_TZ)
        if not is_upcoming(kickoff_date, "Not Started" if status == "U" else "", window_start, window_end):
            continue
        all_matches.append(
            {
                "idEvent": f"pl-{int(fixture['id'])}",
                "strHomeTeam": home,
                "strAwayTeam": away,
                "dateEvent": kickoff_local.date().isoformat(),
                "strTime": kickoff_local.strftime("%H:%M GMT+1"),
                "strCompetition": source["label"],
                "strLeague": source["label"],
                "strCountry": "England",
                "strStatus": "Not Started",
                "sourceUrl": source["url"],
            }
        )

    stats = {}
    for name, results in results_by_team.items():
        played = sorted(results)[-10:]
        wins = sum(for_goals > against_goals for _, for_goals, against_goals in played)
        draws = sum(for_goals == against_goals for _, for_goals, against_goals in played)
        losses = len(played) - wins - draws
        stats[name.casefold()] = {
            "played": len(played),
            "wins": wins,
            "draws": draws,
            "losses": losses,
            "goalsFor": sum(for_goals for _, for_goals, _ in played),
            "goalsAgainst": sum(against_goals for _, _, against_goals in played),
        }

    return all_matches, {**source, "status": "ok", "matchCount": len(all_matches)}, stats


def uefa_team_name(team: object) -> str | None:
    if not isinstance(team, dict):
        return None
    translations = team.get("translations")
    if isinstance(translations, dict):
        for field in ("displayName", "displayOfficialName", "shortName"):
            names = translations.get(field)
            if isinstance(names, dict):
                for language in ("EN", "FR"):
                    name = names.get(language)
                    if isinstance(name, str) and name.strip():
                        return repair_text(name.strip())
    return team_name(team.get("internationalName") or team.get("name"))


def collect_uefa_champions_league(
    window_start: datetime | None = None,
    window_end: datetime | None = None,
) -> tuple[list[dict], dict]:
    if window_start is None or window_end is None:
        window_start, window_end = current_match_window()
    source = {
        key: UEFA_SOURCE_CONFIG[key]
        for key in ("id", "label", "url")
    }

    start_local = window_start.astimezone(LOCAL_TZ)
    end_local = window_end.astimezone(LOCAL_TZ)
    season_year = start_local.year + (1 if start_local.month >= 7 else 0)
    query = urllib.parse.urlencode({
        "competitionId": UEFA_SOURCE_CONFIG["competitionId"],
        "seasonYear": season_year,
        "fromDate": start_local.date().isoformat(),
        "toDate": end_local.date().isoformat(),
        "offset": 0,
        "limit": 100,
    })
    endpoint = f"https://match.uefa.com/v5/matches?{query}"

    try:
        data = json.loads(fetch(endpoint))
    except (OSError, urllib.error.URLError, RuntimeError, ValueError) as error:
        return [], {
            **source,
            "status": "unavailable",
            "matchCount": 0,
            "detail": str(error),
        }

    if not isinstance(data, list):
        return [], {
            **source,
            "status": "unavailable",
            "matchCount": 0,
            "detail": "Le flux UEFA a renvoyé un format inattendu.",
        }

    matches = []
    for event in data:
        if not isinstance(event, dict):
            continue
        kickoff_data = event.get("kickOffTime")
        kickoff = parse_event_date(
            kickoff_data.get("dateTime") if isinstance(kickoff_data, dict) else None
        )
        home = uefa_team_name(event.get("homeTeam"))
        away = uefa_team_name(event.get("awayTeam"))
        if (
            kickoff is None
            or home is None
            or away is None
            or not is_upcoming(
                kickoff,
                "Not Started" if event.get("status") == "UPCOMING" else "",
                window_start,
                window_end,
            )
        ):
            continue

        match_id = event.get("id")
        if match_id is None:
            continue
        kickoff_local = kickoff.astimezone(LOCAL_TZ)
        matches.append({
            "idEvent": f"uefa-ucl-{match_id}",
            "strHomeTeam": home,
            "strAwayTeam": away,
            "dateEvent": kickoff_local.date().isoformat(),
            "strTime": kickoff_local.strftime("%H:%M GMT+1"),
            "strCompetition": source["label"],
            "strLeague": source["label"],
            "strCountry": "Europe",
            "strStatus": "Not Started",
            "sourceUrl": f"https://www.uefa.com/uefachampionsleague/match/{match_id}/",
        })

    return matches, {
        **source,
        "status": "ok" if matches else "no_public_match_data",
        "matchCount": len(matches),
        **({} if matches else {
            "detail": "Aucun match UEFA Champions League à venir dans la fenêtre de cinq jours."
        }),
    }


def deduplicate_matches(matches: list[dict]) -> list[dict]:
    unique_matches = []
    seen_ids = set()
    seen_fixtures = set()
    for match in matches:
        event_id = match["idEvent"]
        fixture = (
            tuple(sorted((
                " ".join(
                    unicodedata.normalize("NFKD", match["strHomeTeam"])
                    .encode("ascii", "ignore").decode("ascii").casefold().split()
                ),
                " ".join(
                    unicodedata.normalize("NFKD", match["strAwayTeam"])
                    .encode("ascii", "ignore").decode("ascii").casefold().split()
                ),
            ))),
            match["dateEvent"],
        )
        if event_id in seen_ids or fixture in seen_fixtures:
            continue
        seen_ids.add(event_id)
        seen_fixtures.add(fixture)
        unique_matches.append(match)
    return unique_matches


def main() -> int:
    window_start, window_end = current_match_window()
    target_day = window_start.astimezone(LOCAL_TZ).date()
    with ThreadPoolExecutor(max_workers=8) as executor:
        page_results = list(
            executor.map(
                collect_official_page,
                OFFICIAL_PAGES,
                repeat(window_start),
                repeat(window_end),
            )
        )
    page_matches = [match for matches, _ in page_results for match in matches]
    page_sources = [source for _, source in page_results]
    pl_matches, pl_source, team_stats = collect_premier_league(window_start, window_end)
    ucl_matches, ucl_source = collect_uefa_champions_league(window_start, window_end)

    all_matches = deduplicate_matches([*pl_matches, *page_matches, *ucl_matches])

    sources = [pl_source, *page_sources, ucl_source]
    successful_sources = sum(source["status"] == "ok" for source in sources)

    snapshot = {
        "matchDay": target_day.isoformat(),
        "windowDays": MATCH_WINDOW.days,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "coverage": (
            "unavailable" if successful_sources == 0 else
            "partial" if any(source["status"] != "ok" for source in sources) else
            "complete"
        ),
        "sources": sources,
        "matches": sorted(
            all_matches,
            key=lambda match: (match["dateEvent"], match["strTime"], match["strLeague"]),
        ),
        "teamStats": team_stats,
    }
    if OUTPUT.exists():
        try:
            previous = json.loads(OUTPUT.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            previous = None
        if isinstance(previous, dict):
            previous_content = {key: value for key, value in previous.items() if key != "updatedAt"}
            current_content = {key: value for key, value in snapshot.items() if key != "updatedAt"}
            if previous_content == current_content:
                print("Official source data is unchanged; keeping the existing publication timestamp.")
                return 0

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Published {len(snapshot['matches'])} matches from {successful_sources}/{len(sources)} "
        f"official sources to {OUTPUT.relative_to(ROOT)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
