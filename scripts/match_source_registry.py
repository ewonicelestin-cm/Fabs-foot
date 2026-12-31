"""Load and validate the repository's public match and expert source registry."""

from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_PATH = ROOT / "scripts" / "match_sources.json"

MATCH_ADAPTER_HOSTS = {
    "premier-league-api": {"www.premierleague.com"},
    "sports-event-jsonld": {
        "www.laliga.com",
        "www.bundesliga.com",
        "ligue1.com",
        "en.legaseriea.it",
        "www.fifa.com",
        "www.uefa.com",
        "www.cafonline.com",
        "copaamerica.com",
        "www.concacaf.com",
        "www.the-afc.com",
    },
    "uefa-matches-api": {"www.uefa.com"},
}
EXPERT_ADAPTER_HOSTS = {
    "footballpredictions-jsonld": {"footballpredictions.net"},
    "manual": {
        "footballwhispers.com",
        "www.forebet.com",
        "www.predictz.com",
    },
}


def _validate_url(value: object, allowed_hosts: set[str], context: str) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{context}: URL must be a string.")
    parsed = urlparse(value)
    if (
        parsed.scheme != "https"
        or parsed.hostname not in allowed_hosts
        or parsed.username
        or parsed.password
    ):
        raise ValueError(f"{context}: URL host or scheme is not approved.")
    return value


def _validate_sources(
    entries: object,
    adapter_hosts: dict[str, set[str]],
    context: str,
) -> list[dict]:
    if not isinstance(entries, list):
        raise ValueError(f"{context} must be a list.")

    validated = []
    seen_ids = set()
    for index, entry in enumerate(entries):
        item_context = f"{context}[{index}]"
        if not isinstance(entry, dict):
            raise ValueError(f"{item_context} must be an object.")
        source_id = entry.get("id")
        label = entry.get("label")
        adapter = entry.get("adapter")
        if not all(isinstance(value, str) and value.strip() for value in (source_id, label, adapter)):
            raise ValueError(f"{item_context} requires non-empty id, label, and adapter.")
        if source_id in seen_ids:
            raise ValueError(f"{item_context} duplicates source id {source_id!r}.")
        seen_ids.add(source_id)
        allowed_hosts = adapter_hosts.get(adapter)
        if allowed_hosts is None:
            raise ValueError(f"{item_context} uses unsupported adapter {adapter!r}.")
        _validate_url(entry.get("url"), allowed_hosts, item_context)

        if adapter == "uefa-matches-api":
            competition_id = entry.get("competitionId")
            if not isinstance(competition_id, int) or competition_id <= 0:
                raise ValueError(f"{item_context} requires a positive competitionId.")
        if adapter == "footballpredictions-jsonld":
            pages = entry.get("schedulePages")
            if not isinstance(pages, list) or not pages:
                raise ValueError(f"{item_context} requires schedulePages.")
            for page in pages:
                _validate_url(page, allowed_hosts, f"{item_context}.schedulePages")

        validated.append(entry)
    return validated


def load_reference_registry(path: Path = REGISTRY_PATH) -> dict[str, list[dict]]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Unable to load match source registry {path}: {error}") from error
    if not isinstance(raw, dict):
        raise ValueError("The match source registry must be an object.")

    match_sources = _validate_sources(
        raw.get("matchSources"), MATCH_ADAPTER_HOSTS, "matchSources"
    )
    expert_sources = _validate_sources(
        raw.get("expertSources"), EXPERT_ADAPTER_HOSTS, "expertSources"
    )
    return {
        "matchSources": match_sources,
        "expertSources": expert_sources,
    }


REFERENCE_REGISTRY = load_reference_registry()
