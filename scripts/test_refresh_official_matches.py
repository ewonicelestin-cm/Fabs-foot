import json
import unittest
from unittest.mock import patch

import refresh_official_matches as collector


class OfficialMatchCollectorTests(unittest.TestCase):
    def test_extracts_sports_events_from_json_ld_graph(self):
        html = """
        <script type="application/ld+json">
        {"@graph":[{"@type":"SportsEvent","startDate":"2026-07-14T19:00:00Z",
        "homeTeam":{"name":"Équipe A"},"awayTeam":{"name":"Équipe B"}}]}
        </script>
        """

        events = collector.find_sports_events(collector.parse_documents(html))

        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["homeTeam"]["name"], "Équipe A")

    def test_event_requires_a_date_and_two_teams(self):
        source = {"id": "test", "label": "Test", "url": "https://example.test"}

        self.assertIsNone(collector.event_to_match({"homeTeam": {"name": "A"}}, source))

    def test_event_uses_gmt_plus_one_for_match_dates_and_times(self):
        source = {"id": "test", "label": "Test", "url": "https://example.test"}
        match = collector.event_to_match({
            "startDate": "2026-07-14T22:30:00Z",
            "homeTeam": {"name": "A"},
            "awayTeam": {"name": "B"},
        }, source)

        self.assertIsNotNone(match)
        self.assertEqual(match["dateEvent"], "2026-07-14")
        self.assertEqual(match["strTime"], "23:30 GMT+1")

    def test_upcoming_window_includes_only_scheduled_future_fixtures(self):
        start = collector.datetime(2026, 7, 14, 12, 0, tzinfo=collector.timezone.utc)
        end = start + collector.timedelta(days=5)

        self.assertTrue(collector.is_upcoming(
            start + collector.timedelta(minutes=1), "Not Started", start, end
        ))
        self.assertTrue(collector.is_upcoming(end, "Not Started", start, end))
        self.assertFalse(collector.is_upcoming(
            start, "Not Started", start, end
        ))
        self.assertFalse(collector.is_upcoming(
            start + collector.timedelta(days=1), "In Play", start, end
        ))
        self.assertFalse(collector.is_upcoming(
            start + collector.timedelta(days=1), "Status unavailable", start, end
        ))
        self.assertFalse(collector.is_upcoming(
            end + collector.timedelta(seconds=1), "Not Started", start, end
        ))

    def test_official_page_keeps_only_scheduled_matches_in_the_five_day_window(self):
        source = {"id": "test", "label": "Test", "url": "https://example.test"}
        start = collector.datetime(2026, 7, 14, 12, 0, tzinfo=collector.timezone.utc)
        end = start + collector.timedelta(days=5)
        html = """
        <script type="application/ld+json">
        {"@graph":[
          {"@type":"SportsEvent","startDate":"2026-07-14T13:00:00Z",
           "eventStatus":"EventScheduled","homeTeam":{"name":"A"},"awayTeam":{"name":"B"}},
          {"@type":"SportsEvent","startDate":"2026-07-14T11:00:00Z",
           "eventStatus":"EventScheduled","homeTeam":{"name":"C"},"awayTeam":{"name":"D"}},
          {"@type":"SportsEvent","startDate":"2026-07-15T13:00:00Z",
           "eventStatus":"EventInProgress","homeTeam":{"name":"E"},"awayTeam":{"name":"F"}},
          {"@type":"SportsEvent","startDate":"2026-07-20T12:00:01Z",
           "eventStatus":"EventScheduled","homeTeam":{"name":"G"},"awayTeam":{"name":"H"}}
        ]}
        </script>
        """
        with patch.object(collector, "fetch", return_value=html.encode()):
            matches, _ = collector.collect_official_page(source, start, end)

        self.assertEqual([(match["strHomeTeam"], match["strStatus"]) for match in matches], [
            ("A", "Not Started"),
        ])

    def test_deduplicates_same_fixture_from_multiple_sources(self):
        first = {
            "idEvent": "source-one-123",
            "strHomeTeam": "Équipe A",
            "strAwayTeam": "Équipe B",
            "dateEvent": "2026-07-14",
            "strTime": "20:00 GMT+1",
        }
        duplicate = {
            **first,
            "idEvent": "source-two-456",
            "strHomeTeam": "  Equipe A ",
            "strTime": "20:05 GMT+1",
        }
        reverse_duplicate = {
            **first,
            "idEvent": "source-three-789",
            "strHomeTeam": "Équipe B",
            "strAwayTeam": "Équipe A",
        }

        self.assertEqual(
            collector.deduplicate_matches([first, duplicate, reverse_duplicate]),
            [first],
        )

    def test_repairs_mojibake_in_team_names(self):
        self.assertEqual(collector.team_name("MÃ¡laga CF"), "Málaga CF")

    def test_uefa_team_name_prefers_translated_display_name(self):
        self.assertEqual(
            collector.uefa_team_name({
                "internationalName": "Paris Saint-Germain",
                "translations": {
                    "displayName": {"EN": "Paris", "FR": "Paris"},
                },
            }),
            "Paris",
        )

    def test_uefa_collector_converts_upcoming_fixtures_to_gmt_plus_one(self):
        start = collector.datetime(2026, 12, 8, 12, 0, tzinfo=collector.timezone.utc)
        end = start + collector.timedelta(days=2)
        response = [{
            "id": 1234,
            "status": "UPCOMING",
            "kickOffTime": {
                "date": "2026-12-08",
                "dateTime": "2026-12-08T20:00:00Z",
                "utcOffsetInHours": 1,
            },
            "homeTeam": {
                "translations": {"displayName": {"EN": "Paris", "FR": "Paris"}},
            },
            "awayTeam": {
                "translations": {"displayName": {"EN": "Madrid", "FR": "Madrid"}},
            },
        }, {
            "id": 1235,
            "status": "FINISHED",
            "kickOffTime": {
                "date": "2026-12-08",
                "dateTime": "2026-12-08T19:00:00Z",
            },
            "homeTeam": {"translations": {"displayName": {"EN": "Club A"}}},
            "awayTeam": {"translations": {"displayName": {"EN": "Club B"}}},
        }]
        with patch.object(collector, "fetch", return_value=json.dumps(response).encode()):
            matches, source = collector.collect_uefa_champions_league(start, end)

        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["idEvent"], "uefa-ucl-1234")
        self.assertEqual(matches[0]["strHomeTeam"], "Paris")
        self.assertEqual(matches[0]["strAwayTeam"], "Madrid")
        self.assertEqual(matches[0]["strLeague"], "UEFA Champions League")
        self.assertEqual(matches[0]["dateEvent"], "2026-12-08")
        self.assertEqual(matches[0]["strTime"], "21:00 GMT+1")
        self.assertEqual(source["status"], "ok")
        self.assertEqual(source["matchCount"], 1)

    def test_uefa_collector_reports_unavailable_feed(self):
        with patch.object(collector, "fetch", side_effect=OSError("offline")):
            matches, source = collector.collect_uefa_champions_league()

        self.assertEqual(matches, [])
        self.assertEqual(source["status"], "unavailable")

    def test_unavailable_page_is_reported_without_fabricated_matches(self):
        source = {"id": "test", "label": "Test", "url": "https://example.test"}
        with patch.object(collector, "fetch", side_effect=OSError("offline")):
            matches, status = collector.collect_official_page(source)

        self.assertEqual(matches, [])
        self.assertEqual(status["status"], "unavailable")

    def test_matching_snapshot_preserves_publication_timestamp(self):
        snapshot = {
            "matchDay": collector.current_match_window()[0].astimezone(
                collector.LOCAL_TZ
            ).date().isoformat(),
            "windowDays": collector.MATCH_WINDOW.days,
            "updatedAt": "2026-07-14T12:00:00+00:00",
            "coverage": "partial",
            "sources": [
                {
                    "id": "premier-league", "label": "Premier League",
                    "url": "https://www.premierleague.com/", "status": "ok",
                    "matchCount": 0,
                },
                {
                    "id": "page", "label": "Page", "url": "https://example.test",
                    "status": "no_public_match_data", "matchCount": 0, "detail": "no data",
                },
                {
                    "id": "uefa-champions-league", "label": "UEFA Champions League",
                    "url": "https://www.uefa.com/uefachampionsleague/fixtures-results/",
                    "status": "no_public_match_data", "matchCount": 0,
                },
            ],
            "matches": [],
            "teamStats": {},
        }
        with patch.object(collector, "OUTPUT") as output:
            output.exists.return_value = True
            output.read_text.return_value = json.dumps(snapshot)
            with patch.object(collector, "collect_official_page", return_value=([], {
                "id": "page", "label": "Page", "url": "https://example.test",
                "status": "no_public_match_data", "matchCount": 0,
                "detail": "no data",
            })), patch.object(collector, "collect_premier_league", return_value=([], {
                "id": "premier-league", "label": "Premier League",
                "url": "https://www.premierleague.com/", "status": "ok", "matchCount": 0,
            }, {})), patch.object(collector, "collect_uefa_champions_league", return_value=([], {
                "id": "uefa-champions-league", "label": "UEFA Champions League",
                "url": "https://www.uefa.com/uefachampionsleague/fixtures-results/",
                "status": "no_public_match_data", "matchCount": 0,
            })), patch.object(collector, "OFFICIAL_PAGES", [{}]):
                result = collector.main()

        self.assertEqual(result, 0)
        output.write_text.assert_not_called()

    def test_unavailable_sources_publish_an_empty_current_day_snapshot(self):
        old_snapshot = {
            "matchDay": "2026-07-13",
            "updatedAt": "2026-07-13T23:00:00+00:00",
            "coverage": "partial",
            "sources": [],
            "matches": [{"idEvent": "old-match"}],
            "teamStats": {},
        }
        unavailable_source = {
            "id": "page",
            "label": "Page",
            "url": "https://example.test",
            "status": "unavailable",
            "matchCount": 0,
            "detail": "offline",
        }
        with patch.object(collector, "OUTPUT") as output:
            output.exists.return_value = True
            output.read_text.return_value = json.dumps(old_snapshot)
            with patch.object(
                collector, "collect_official_page", return_value=([], unavailable_source)
            ), patch.object(
                collector,
                "collect_premier_league",
                return_value=([], {**unavailable_source, "id": "pl"}, {}),
            ), patch.object(
                collector,
                "collect_uefa_champions_league",
                return_value=([], {**unavailable_source, "id": "uefa-champions-league"}),
            ), patch.object(collector, "OFFICIAL_PAGES", [{}]):
                result = collector.main()

        self.assertEqual(result, 0)
        published = json.loads(output.write_text.call_args.args[0])
        self.assertEqual(published["matches"], [])
        self.assertEqual(published["coverage"], "unavailable")
        self.assertEqual(
            published["matchDay"],
            collector.current_match_window()[0].astimezone(
                collector.LOCAL_TZ
            ).date().isoformat(),
        )


if __name__ == "__main__":
    unittest.main()
