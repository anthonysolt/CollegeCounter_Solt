"""A competition's home platform URL: validation, editing, import and the public API."""

from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from cc.competition_urls import clean_competition_url, default_competition_url
from cc.models import Competition, Match

from .helpers import Fixtures, admin_settings, dev_client
from .test_imports import faceit_item


class CleanCompetitionUrlTests(SimpleTestCase):
    def test_blank_values_clear_the_url(self):
        for value in (None, "", "   "):
            self.assertIsNone(clean_competition_url(value))

    def test_valid_urls_are_stripped(self):
        self.assertEqual(
            clean_competition_url("  https://example.com/league  "),
            "https://example.com/league",
        )

    def test_invalid_urls(self):
        for value in ("not a url", "ftp://example.com", "javascript:alert(1)", 5):
            with self.assertRaises(ValueError, msg=value):
                clean_competition_url(value)
        with self.assertRaises(ValueError):
            clean_competition_url("https://example.com/" + "a" * 200)

    def test_default_url(self):
        self.assertEqual(
            default_competition_url("faceit", "abc"),
            "https://www.faceit.com/en/championship/abc",
        )
        self.assertIsNone(default_competition_url("faceit", ""))
        self.assertIsNone(default_competition_url("leaguespot", "abc"))


@admin_settings
class UpdateCompetitionUrlTests(Fixtures, TestCase):
    def setUp(self):
        self.make_base()
        self.client = dev_client()

    def patch(self, data, competition_id=None):
        url = reverse("update_competition", args=[competition_id or self.competition.id])
        return self.client.patch(url, data, format="json")

    def test_set_and_clear(self):
        response = self.patch({"url": "https://example.com/league"})
        self.assertEqual(response.status_code, 200, response.content)
        self.competition.refresh_from_db()
        self.assertEqual(self.competition.url, "https://example.com/league")

        self.assertEqual(self.patch({"url": ""}).status_code, 200)
        self.competition.refresh_from_db()
        self.assertIsNone(self.competition.url)

    def test_errors(self):
        self.assertEqual(self.patch({}).status_code, 400)
        self.assertEqual(self.patch({"url": "nope"}).status_code, 400)
        missing = "00000000-0000-0000-0000-000000000000"
        self.assertEqual(self.patch({"url": ""}, missing).status_code, 404)

    def test_playoff_spots(self):
        response = self.patch({"playoff_spots": 3})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["playoff_spots"], 3)
        self.competition.refresh_from_db()
        self.assertEqual(self.competition.playoff_spots, 3)

        # Fields left out are unchanged
        self.patch({"url": "https://example.com/league"})
        self.competition.refresh_from_db()
        self.assertEqual(self.competition.playoff_spots, 3)

        self.assertEqual(self.patch({"playoff_spots": None}).status_code, 200)
        self.competition.refresh_from_db()
        self.assertIsNone(self.competition.playoff_spots)
        self.assertEqual(self.competition.url, "https://example.com/league")

    def test_invalid_playoff_spots(self):
        for value in (0, -1, 101, 2.5, "3", True):
            response = self.patch({"playoff_spots": value, "url": "https://x.com"})
            self.assertEqual(response.status_code, 400, value)
        self.competition.refresh_from_db()
        self.assertIsNone(self.competition.url)

    def test_listed_with_competitions(self):
        self.patch({"url": "https://example.com/league", "playoff_spots": 4})
        competitions = self.client.get(reverse("list_competitions")).json()["competitions"]
        self.assertEqual(competitions[0]["url"], "https://example.com/league")
        self.assertEqual(competitions[0]["playoff_spots"], 4)

    def test_requires_auth(self):
        response = APIClient().patch(
            reverse("update_competition", args=[self.competition.id]),
            {"url": ""},
            format="json",
        )
        self.assertEqual(response.status_code, 401)


@admin_settings
class ImportCompetitionUrlTests(Fixtures, TestCase):
    def setUp(self):
        self.make_base()
        self.client = dev_client()

    def post(self, **data):
        payload = {
            "platform": "faceit",
            "competition_name": "Imported",
            "season_id": str(self.season.id),
            "data": {"items": [faceit_item()]},
        }
        payload.update(data)
        return self.client.post(reverse("import_matches"), payload, format="json")

    def imported(self):
        return Competition.objects.get(name="Imported")

    def test_given_url_is_saved(self):
        response = self.post(competition_url=" https://example.com/league ")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.imported().url, "https://example.com/league")

    def test_invalid_url_writes_nothing(self):
        response = self.post(competition_url="nope")
        self.assertEqual(response.status_code, 400)
        self.assertIn("competition_url", response.json()["error"])
        self.assertFalse(Competition.objects.filter(name="Imported").exists())
        self.assertFalse(Match.objects.exists())

    def test_faceit_source_gets_a_default_url(self):
        self.post(source_id="champ-1")
        self.assertEqual(
            self.imported().url, "https://www.faceit.com/en/championship/champ-1"
        )

    def test_no_source_and_no_url_leaves_it_empty(self):
        self.post()
        self.assertIsNone(self.imported().url)

    def test_reimport_keeps_a_hand_set_url(self):
        self.post(source_id="champ-1")
        competition = self.imported()
        competition.url = "https://example.com/hand-set"
        competition.save()

        self.post(source_id="champ-1")
        self.assertEqual(self.imported().url, "https://example.com/hand-set")
        # ...unless a new one is given
        self.post(source_id="champ-1", competition_url="https://example.com/new")
        self.assertEqual(self.imported().url, "https://example.com/new")


class PublicCompetitionUrlTests(Fixtures, TestCase):
    def setUp(self):
        self.make_base()

    def test_public_competitions_include_url(self):
        Competition.objects.create(name="league")  # duplicate without a URL
        self.competition.url = "https://example.com/league"
        self.competition.save()
        Competition.objects.create(name="Cup")

        results = APIClient().get(reverse("public_competitions")).json()["results"]
        self.assertEqual(
            results,
            [
                {"name": "Cup", "url": None},
                {"name": "League", "url": "https://example.com/league"},
            ],
        )
