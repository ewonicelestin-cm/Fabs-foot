import unittest
from datetime import datetime, timezone
from unittest.mock import patch

import refresh_official_matches as collector


class OfficialMatchCollectorTests(unittest.TestCase):
    def test_validation_rejects_invalid_matches(self):
        self.assertFalse(collector.is_valid_match({"strHomeTeam": "", "strAwayTeam": "PSG", "dateEvent": "2026-12-05"}))
        self.assertFalse(collector.is_valid_match({"strHomeTeam": "Auxerre", "strAwayTeam": "", "dateEvent": "2026-12-05"}))
        self.assertFalse(collector.is_valid_match({"strHomeTeam": "Auxerre", "strAwayTeam": "Marseille", "dateEvent": ""}))
        self.assertTrue(collector.is_valid_match({"strHomeTeam": "Auxerre", "strAwayTeam": "Marseille", "dateEvent": "2026-12-05"}))

    def test_parse_fixture_text_extracts_exact_list(self):
        sample_text = """=== LIGUE 1 - JOURNÉE 13 ===
12/12 17:15 Lille vs Auxerre
"""
        # On fige l'horloge avant le 12/12/2026 : la rencontre doit être vue comme à venir,
        # sinon le filtre is_active_future_match l'exclut dès que la date réelle la dépasse.
        with patch.object(collector, "datetime") as mock_datetime:
            mock_datetime.now.return_value = datetime(2026, 12, 1, tzinfo=timezone.utc)
            matches = collector.parse_fixture_text(sample_text)

        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["strCompetition"], "LIGUE 1")
        self.assertEqual(matches[0]["strLeague"], "LIGUE 1 - JOURNÉE 13")
        self.assertEqual(matches[0]["strHomeTeam"], "Lille")
        self.assertEqual(matches[0]["strAwayTeam"], "Auxerre")
        self.assertEqual(matches[0]["dateEvent"], "2026-12-12")
        self.assertEqual(matches[0]["strTime"], "17:15 UTC")


if __name__ == "__main__":
    unittest.main()
