import json
import tempfile
import unittest
from pathlib import Path

from match_source_registry import REFERENCE_REGISTRY, load_reference_registry


class MatchSourceRegistryTests(unittest.TestCase):
    def test_registry_configures_uefa_leagues_and_public_expert_source(self):
        match_sources = REFERENCE_REGISTRY["matchSources"]
        expert_sources = REFERENCE_REGISTRY["expertSources"]
        adapters = {source["adapter"] for source in match_sources}

        self.assertIn("uefa-matches-api", adapters)
        self.assertIn("sports-event-jsonld", adapters)
        self.assertIn(
            "uefa-champions-league",
            {source["id"] for source in match_sources},
        )
        self.assertIn(
            "footballpredictions-jsonld",
            {source["adapter"] for source in expert_sources},
        )

    def test_registry_rejects_urls_outside_the_approved_source_hosts(self):
        registry_path = Path(__file__).with_name("match_sources.json")
        registry = json.loads(registry_path.read_text(encoding="utf-8"))
        registry["matchSources"][0]["url"] = "https://127.0.0.1/private"

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sources.json"
            path.write_text(json.dumps(registry), encoding="utf-8")
            with self.assertRaises(ValueError):
                load_reference_registry(path)


if __name__ == "__main__":
    unittest.main()
