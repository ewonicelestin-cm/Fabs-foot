#!/usr/bin/env python3
"""Refresh expert-published fixtures and explicit 1X2 picks from public pages."""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

import refresh_official_matches as official
from match_source_registry import REFERENCE_REGISTRY

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "data" / "expert-predictions.json"
USER_AGENT = "FabFootExpertPredictions/1.0 (+https://github.com/ewonicelestin-cm/Fabs-foot)"
LOCAL_TZ = timezone(timedelta(hours=1))
MATCH_WINDOW = timedelta(days=5)
MAX_WORKERS = 4
FOOTBALLPREDICTIONS_HOST = "footballpredictions.net"
ALLOWED_REDIRECT_HOSTS = {FOOTBALLPREDICTIONS_HOST, f"www.{FOOTBALLPREDICTIONS_HOST}"}

EXPERT_SOURCE_CONFIG = REFERENCE_REGISTRY["expertSources"]
ACTIVE_SOURCE_CONFIG = next(
    source for source in EXPERT_SOURCE_CONFIG
    if source["adapter"] == "footballpredictions-jsonld"
)
ACTIVE_SOURCE = {
    key: ACTIVE_SOURCE_CONFIG[key] for key in ("id", "label", "url")
}
SCHEDULE_PAGES = tuple(ACTIVE_SOURCE_CONFIG["schedulePages"])
MANUAL_SOURCES = [
    {
        "id": source["id"],
        "label": source["label"],
        "url": source["url"],
        "status": "manual_only",
        "matchCount": 0,
        "predictionCount": 0,
        "detail": source.get("detail", "Aucun extracteur automatique n’est configuré."),
    }
    for source in EXPERT_SOURCE_CONFIG
    if source["adapter"] == "manual"
]


class VisibleTextParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._hidden_depth = 0
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in {"script", "style", "noscript", "svg"}:
            self._hidden_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in {"script", "style", "noscript", "svg"} and self._hidden_depth:
            self._hidden_depth -= 1

    def handle_data(self, data: str) -> None:
        if not self._hidden_depth and data.strip():
            self._parts.append(data.strip())


class SameHostRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, file, code, message, headers, new_url):
        target = urllib.parse.urlparse(urllib.parse.urljoin(request.full_url, new_url))
        if target.scheme != "https" or target.hostname not in ALLOWED_REDIRECT_HOSTS:
            raise urllib.error.URLError("Redirect outside the approved public source")
        return super().redirect_request(request, file, code, message, headers, new_url)


def fetch_html(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    opener = urllib.request.build_opener(SameHostRedirectHandler())
    with opener.open(request, timeout=12) as response:
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}")
        return response.read().decode("utf-8", "replace")


def normalize_name(value: str) -> str:
    value = official.repair_text(value)
    value = value.casefold()
    value = "".join(
        character
        for character in unicodedata.normalize("NFKD", value)
        if not unicodedata.category(character).startswith("M")
    )
    return re.sub(r"\s+", " ", value).strip().casefold()


def event_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    parsed = urllib.parse.urlparse(value)
    if (
        parsed.scheme != "https"
        or parsed.hostname != FOOTBALLPREDICTIONS_HOST
        or not parsed.path.startswith("/")
    ):
        return None
    return urllib.parse.urlunparse(parsed._replace(fragment=""))


def parse_schedule_page(
    html: str,
    window_start: datetime,
    window_end: datetime,
) -> list[dict]:
    matches = []
    for document in official.parse_documents(html):
        for event in official.find_sports_events(document):
            source_match = official.event_to_match(event, ACTIVE_SOURCE)
            kickoff = official.parse_event_date(event.get("startDate"))
            url = event_url(event.get("url"))
            if (
                source_match is None
                or kickoff is None
                or url is None
                or not official.is_upcoming(
                    kickoff,
                    source_match["strStatus"],
                    window_start,
                    window_end,
                )
            ):
                continue

            home = source_match["strHomeTeam"]
            away = source_match["strAwayTeam"]
            local_kickoff = kickoff.astimezone(LOCAL_TZ)
            source_match.update({
                "idEvent": expert_event_id(home, away, local_kickoff.date().isoformat()),
                "strCompetition": competition_name(event),
                "strLeague": competition_name(event),
                "sourceUrl": url,
                "sourceType": "expert",
                "sourceLabel": ACTIVE_SOURCE["label"],
                "expertPredictions": [],
            })
            matches.append(source_match)
    return deduplicate_fixtures(matches)


def competition_name(event: dict) -> str:
    location = event.get("location")
    if isinstance(location, dict):
        name = location.get("name")
        if isinstance(name, str) and name.strip():
            return official.repair_text(name.strip())
    return "Compétition non précisée"


def expert_event_id(home: str, away: str, date_event: str) -> str:
    key = "|".join((normalize_name(home), normalize_name(away), date_event))
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
    return f"expert-footballpredictions-{digest}"


def fixture_key(match: dict) -> tuple[str, str, str] | None:
    home, away, date_event = (
        match.get("strHomeTeam"),
        match.get("strAwayTeam"),
        match.get("dateEvent"),
    )
    if not all(isinstance(value, str) and value.strip() for value in (home, away, date_event)):
        return None
    return tuple(sorted((normalize_name(home), normalize_name(away)))) + (date_event,)


def deduplicate_fixtures(matches: list[dict]) -> list[dict]:
    unique = []
    seen = set()
    for match in matches:
        key = fixture_key(match)
        if key is not None and key not in seen:
            seen.add(key)
            unique.append(match)
    return unique


def extract_full_time_pick(html: str, home: str, away: str) -> str | None:
    parser = VisibleTextParser()
    parser.feed(html)
    text = re.sub(r"\s+", " ", " ".join(parser._parts))
    label = re.search(r"Full-Time Result Prediction", text, re.IGNORECASE)
    if label is None:
        return None

    # Only inspect the value immediately following the site's explicit 1X2 label.
    tail = text[label.end():label.end() + 180]
    draw = re.match(r"\s*\W*(?:the\s+match\s+will\s+be\s+a\s+)?draw\b", tail, re.IGNORECASE)
    if draw:
        return "Nul"

    matching_picks = []
    for team, selection in ((home, "Domicile"), (away, "Extérieur")):
        team_pattern = re.escape(re.sub(r"\s+", " ", team.strip()))
        if re.search(rf"(?<![\w]){team_pattern}\s+to\s+win\b", tail, re.IGNORECASE):
            matching_picks.append(selection)
    return matching_picks[0] if len(matching_picks) == 1 else None


def event_page_matches_fixture(html: str, fixture: dict) -> bool:
    for document in official.parse_documents(html):
        for event in official.find_sports_events(document):
            home = official.team_name(event.get("homeTeam"))
            away = official.team_name(event.get("awayTeam"))
            kickoff = official.parse_event_date(event.get("startDate"))
            if (
                home
                and away
                and kickoff
                and normalize_name(home) == normalize_name(fixture["strHomeTeam"])
                and normalize_name(away) == normalize_name(fixture["strAwayTeam"])
                and kickoff.astimezone(LOCAL_TZ).date().isoformat() == fixture["dateEvent"]
            ):
                return True
    return False



def _norm_text(value):
    return re.sub(r"[^a-z0-9]", "", (value or "").lower())

def title_matches_fixture(html, match):
    m = re.search(r"<title>(.*?)</title>", html, re.S | re.I)
    if not m:
        return False
    title = _norm_text(m.group(1))
    return (_norm_text(match.get("strHomeTeam")) in title
            and _norm_text(match.get("strAwayTeam")) in title)

def extract_published_picks(html):
    text = re.sub(r"<script.*?</script>|<style.*?</style>", " ", html, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text)
    patterns = [
        ("Full-Time Result", r"Full-Time Result Prediction\W{0,3}(.+? to Win|Draw)\b"),
        ("Correct Score", r"Correct Score Prediction\W{0,3}(\d+\s*-\s*\d+)"),
        ("Over/Under 2.5 Goals", r"Over/Under 2\.5 Goals Prediction\W{0,3}((?:Over|Under) 2\.5)"),
        ("Both Teams to Score", r"Both Teams to Score Prediction\W{0,3}(Yes|No)\b"),
    ]
    picks = []
    for market, pattern in patterns:
        m = re.search(pattern, text, re.I)
        if m:
            picks.append(market + ": " + m.group(1).strip())
    return picks

def fetch_event_pick(match: dict) -> tuple[dict, str | None, bool]:
    url = event_url(match.get("sourceUrl"))
    if url is None:
        return match, None, False
    try:
        html = fetch_html(url)
    except (OSError, urllib.error.URLError, RuntimeError):
        return match, None, False

    if not (event_page_matches_fixture(html, match) or title_matches_fixture(html, match)):
        return match, None, False

    picks = extract_published_picks(html)
    pick = picks[0] if picks else None
    if picks:
        match["expertPredictions"] = [
            {
                "sourceId": ACTIVE_SOURCE["id"],
                "sourceName": ACTIVE_SOURCE["label"],
                "selection": selection,
                "sourceUrl": url,
            }
            for selection in picks
        ]
    return match, pick, True


def collect_expert_predictions(
    window_start: datetime | None = None,
    window_end: datetime | None = None,
) -> tuple[list[dict], list[dict]]:
    if window_start is None:
        window_start = datetime.now(timezone.utc)
    if window_start.tzinfo is None:
        window_start = window_start.replace(tzinfo=timezone.utc)
    window_start = window_start.astimezone(timezone.utc)
    if window_end is None:
        window_end = window_start + MATCH_WINDOW
    else:
        window_end = window_end.astimezone(timezone.utc)

    page_errors = []
    page_successes = 0
    matches = []
    for url in SCHEDULE_PAGES:
        try:
            html = fetch_html(url)
        except (OSError, urllib.error.URLError, RuntimeError):
            page_errors.append(url)
            continue
        page_successes += 1
        matches.extend(parse_schedule_page(html, window_start, window_end))

    matches = deduplicate_fixtures(matches)
    prediction_count = 0
    detail_page_failures = 0
    if matches:
        with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
            fetched = list(executor.map(fetch_event_pick, matches))
        matches = [match for match, _, _ in fetched]
        prediction_count = sum(pick is not None for _, pick, _ in fetched)
        detail_page_failures = sum(not fetched_ok for _, _, fetched_ok in fetched)

    if page_successes == 0:
        active_status = {
            **ACTIVE_SOURCE,
            "status": "unavailable",
            "matchCount": 0,
            "predictionCount": 0,
            "detail": "Les pages publiques de programmation n’ont pas pu être récupérées.",
        }
        matches = []
    elif not matches:
        active_status = {
            **ACTIVE_SOURCE,
            "status": "no_public_match_data",
            "matchCount": 0,
            "predictionCount": 0,
            "detail": "Aucun match futur lisible n’a été publié dans la fenêtre de cinq jours.",
        }
    else:
        detail = None
        if page_errors:
            detail = "Une partie des pages de programmation n’a pas répondu."
        elif detail_page_failures:
            detail = "Certaines pages de match n’ont pas répondu; leurs pronostics restent indisponibles."
        elif prediction_count == 0:
            detail = "Matchs publiés récupérés; aucun pronostic 1N2 explicite n’a été reconnu."
        active_status = {
            **ACTIVE_SOURCE,
            "status": "ok",
            "matchCount": len(matches),
            "predictionCount": prediction_count,
            **({"detail": detail} if detail else {}),
        }

    return matches, [active_status, *MANUAL_SOURCES]


def write_snapshot(fixtures: list[dict], sources: list[dict]) -> bool:
    snapshot = {
        "windowDays": MATCH_WINDOW.days,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "sources": sources,
        "fixtures": fixtures,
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
                print("Expert prediction data is unchanged; keeping the existing publication timestamp.")
                return False

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return True


def main() -> int:
    window_start, window_end = official.current_match_window()
    fixtures, sources = collect_expert_predictions(window_start, window_end)
    write_snapshot(fixtures, sources)
    active_source = sources[0]
    print(
        f"Published {len(fixtures)} expert-listed fixtures and "
        f"{active_source['predictionCount']} explicit 1X2 picks to "
        f"{OUTPUT.relative_to(ROOT)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
