import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import refresh_expert_predictions as collector


class ExpertPredictionCollectorTests(unittest.TestCase):
    def setUp(self):
        self.window_start = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
        self.window_end = self.window_start + timedelta(days=5)

    def test_schedule_parser_keeps_only_scheduled_future_events_with_safe_urls(self):
        html = """
        <script type="application/ld+json">
        {"@graph":[
          {"@type":"SportsEvent","name":"A v B",
           "url":"https://footballpredictions.net/a-v-b-predictions-betting-tips",
           "startDate":"2026-12-02T18:00:00Z","eventStatus":"https://schema.org/EventScheduled",
           "homeTeam":{"name":"Équipe A"},"awayTeam":{"name":"Équipe B"},
           "location":{"@type":"Place","name":"Ligue Test"}},
          {"@type":"SportsEvent","url":"https://footballpredictions.net/past",
           "startDate":"2026-12-01T11:00:00Z","eventStatus":"https://schema.org/EventScheduled",
           "homeTeam":{"name":"C"},"awayTeam":{"name":"D"}},
          {"@type":"SportsEvent","url":"https://outside.example/a-v-b",
           "startDate":"2026-12-02T18:00:00Z","eventStatus":"https://schema.org/EventScheduled",
           "homeTeam":{"name":"E"},"awayTeam":{"name":"F"}}
        ]}
        </script>
        """

        fixtures = collector.parse_schedule_page(html, self.window_start, self.window_end)

        self.assertEqual(len(fixtures), 1)
        self.assertEqual(fixtures[0]["strHomeTeam"], "Équipe A")
        self.assertEqual(fixtures[0]["strCompetition"], "Ligue Test")
        self.assertEqual(fixtures[0]["sourceType"], "expert")
        self.assertTrue(fixtures[0]["idEvent"].startswith("expert-footballpredictions-"))

    def test_extracts_only_explicit_full_time_result_selection(self):
        html = """
        <h3>Over/Under 2.5 Goals Prediction</h3><p>Over 2.5</p>
        <h3>Full-Time Result Prediction</h3><p>👉</p><p>Liverpool to Win</p>
        <p>Our correct score prediction is 3-0.</p>
        """

        self.assertEqual(
            collector.extract_full_time_pick(html, "Liverpool", "Sunderland"),
            "Domicile",
        )
        self.assertEqual(
            collector.extract_full_time_pick(
                "<h3>Full-Time Result Prediction</h3><p>👉 Draw</p>",
                "Liverpool",
                "Sunderland",
            ),
            "Nul",
        )
        self.assertEqual(
            collector.extract_full_time_pick(
                "<h3>Full-Time Result Prediction</h3><p>👉 Sunderland to Win</p>",
                "Liverpool",
                "Sunderland",
            ),
            "Extérieur",
        )
        self.assertIsNone(
            collector.extract_full_time_pick(
                "<p>Over/Under 2.5 Goals Prediction: Over 2.5</p>",
                "Liverpool",
                "Sunderland",
            )
        )

    def test_event_pick_keeps_source_attribution_and_link(self):
        fixture = {
            "strHomeTeam": "Liverpool",
            "strAwayTeam": "Sunderland",
            "dateEvent": "2026-12-02",
            "sourceUrl": "https://footballpredictions.net/liverpool-v-sunderland-predictions-betting-tips",
        }
        with patch.object(
            collector,
            "fetch_html",
            return_value="""
            <script type="application/ld+json">
            {"@type":"SportsEvent","startDate":"2026-12-02T19:30:00Z",
             "homeTeam":{"name":"Liverpool"},"awayTeam":{"name":"Sunderland"}}
            </script>
            <h3>Full-Time Result Prediction</h3><p>Liverpool to Win</p>
            """,
        ):
            updated, selection, fetched = collector.fetch_event_pick(fixture)

            self.assertTrue(fetched)
        self.assertEqual(selection, "Domicile")
        self.assertEqual(updated["expertPredictions"][0]["sourceId"], "footballpredictions")
        self.assertEqual(updated["expertPredictions"][0]["sourceUrl"], fixture["sourceUrl"])

    def test_event_pick_rejects_an_article_for_a_different_fixture(self):
        fixture = {
            "strHomeTeam": "Liverpool",
            "strAwayTeam": "Sunderland",
            "dateEvent": "2026-12-02",
            "sourceUrl": "https://footballpredictions.net/liverpool-v-sunderland-predictions-betting-tips",
        }
        with patch.object(
            collector,
            "fetch_html",
            return_value="""
            <script type="application/ld+json">
            {"@type":"SportsEvent","startDate":"2026-12-02T19:30:00Z",
             "homeTeam":{"name":"Everton"},"awayTeam":{"name":"Tottenham"}}
            </script>
            <h3>Full-Time Result Prediction</h3><p>Liverpool to Win</p>
            """,
        ):
            updated, selection, fetched = collector.fetch_event_pick(fixture)

        self.assertFalse(fetched)
        self.assertIsNone(selection)
        self.assertNotIn("expertPredictions", updated)

    def test_deduplicates_same_fixture_across_schedule_pages(self):
        first = {
            "strHomeTeam": "Équipe A",
            "strAwayTeam": "Équipe B",
            "dateEvent": "2026-12-02",
        }
        duplicate = {
            **first,
            "strHomeTeam": "Equipe A",
        }

        self.assertEqual(collector.deduplicate_fixtures([first, duplicate]), [first])

    def test_inaccessible_sources_remain_manual_and_are_not_fetched(self):
        self.assertEqual(
            [source["id"] for source in collector.MANUAL_SOURCES],
            ["football-whispers", "forebet", "predictz"],
        )
        self.assertTrue(all(source["status"] == "manual_only" for source in collector.MANUAL_SOURCES))

    def test_snapshot_does_not_rewrite_identical_content(self):
        snapshot = {
            "windowDays": 5,
            "updatedAt": "2026-12-01T12:00:00+00:00",
            "sources": [],
            "fixtures": [],
        }
        with patch.object(collector, "OUTPUT") as output:
            output.exists.return_value = True
            output.read_text.return_value = json.dumps(snapshot)
            self.assertFalse(collector.write_snapshot([], []))
            output.write_text.assert_not_called()


if __name__ == "__main__":
    unittest.main()
