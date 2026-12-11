"""The competitions each league standings page lists: admin and public."""

import uuid

from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from cc.models import Competition, Group, PlayoffBracket, StandingsPageCompetition

from .helpers import Fixtures, admin_settings, dev_client, past_season


@admin_settings
class StandingsPageAdminTests(Fixtures, TestCase):
    def setUp(self):
        self.make_base()
        self.other = Competition.objects.create(name="Other League")
        self.client = dev_client()
        self.url = reverse("standings_page", args=["pcl"])

    def put(self, names):
        return self.client.put(self.url, {"competition_names": names}, format="json")

    def test_empty_by_default(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"league": "pcl", "competition_names": []})

    def test_put_replaces_list_in_order(self):
        self.put(["League"])
        response = self.put(["Other League", " league "])
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["competition_names"], ["Other League", "league"])
        self.assertEqual(
            self.client.get(self.url).json()["competition_names"],
            ["Other League", "league"],
        )

    def test_leagues_are_separate(self):
        self.put(["League"])
        other = self.client.get(reverse("standings_page", args=["necc"]))
        self.assertEqual(other.json()["competition_names"], [])

    def test_validation(self):
        for names, message in (
            ("League", "must be a list"),
            (["League", ""], "empty name"),
            (["League", "LEAGUE"], "more than once"),
            (["Nope"], "not found: Nope"),
        ):
            with self.subTest(names=names):
                response = self.put(names)
                self.assertEqual(response.status_code, 400)
                self.assertIn(message, response.json()["error"])
        # A rejected save leaves the list alone
        self.put(["League"])
        self.put(["Nope"])
        self.assertEqual(self.client.get(self.url).json()["competition_names"], ["League"])

    def test_requires_auth(self):
        response = APIClient().get(self.url)
        self.assertEqual(response.status_code, 401)


class PublicStandingsPageTests(Fixtures, TestCase):
    def setUp(self):
        self.make_base()
        self.client = APIClient()
        self.other = Competition.objects.create(name="Other League")
        self.unused = Competition.objects.create(name="Unused")
        for order, name in enumerate(["Other League", "League", "Unused"]):
            StandingsPageCompetition.objects.create(
                league="pcl", competition_name=name, order=order
            )

    def get(self, **params):
        return self.client.get(reverse("public_standings_page"), params)

    def test_lists_in_order(self):
        response = self.get(league="pcl")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"league": "pcl", "competition_names": ["Other League", "League", "Unused"]},
        )

    def test_season_keeps_competitions_with_groups_or_playoffs(self):
        Group.objects.create(name="A", competition=self.competition, season=self.season)
        PlayoffBracket.objects.create(
            competition=self.other, season=self.season, team_count=4
        )
        # Set up in another season only
        Group.objects.create(name="A", competition=self.unused, season=past_season("Old"))
        response = self.get(league="pcl", season_id=self.season.id)
        self.assertEqual(response.json()["competition_names"], ["Other League", "League"])

    def test_unknown_league_is_empty(self):
        self.assertEqual(self.get(league="nope").json()["competition_names"], [])

    def test_errors(self):
        self.assertEqual(self.get().status_code, 400)
        self.assertEqual(self.get(league="pcl", season_id="bad").status_code, 400)
        self.assertEqual(
            self.get(league="pcl", season_id=uuid.uuid4()).status_code, 404
        )
