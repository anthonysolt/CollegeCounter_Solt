"""Playoff brackets: shape, admin editing and the public standings."""

from datetime import timedelta

from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from cc.models import Competition, Match, PlayoffBracket, PlayoffSlot, Team
from cc.playoffs import bracket_rounds, byes_needed, round_name, slots_in_round

from .helpers import Fixtures, admin_settings, dev_client, past_season, token_client


class BracketShapeTests(SimpleTestCase):
    def test_rounds_and_byes(self):
        for teams, rounds, byes in [
            (2, 1, 0), (3, 2, 1), (4, 2, 0), (6, 3, 2), (8, 3, 0), (16, 4, 0), (64, 6, 0),
        ]:
            self.assertEqual(bracket_rounds(teams), rounds, teams)
            self.assertEqual(byes_needed(teams), byes, teams)

    def test_slots_per_round(self):
        self.assertEqual([slots_in_round(3, r) for r in (1, 2, 3)], [4, 2, 1])

    def test_round_names(self):
        self.assertEqual(
            [round_name(4, r) for r in (1, 2, 3, 4)],
            ["Round of 16", "Quarterfinals", "Semifinals", "Final"],
        )
        self.assertEqual(round_name(1, 1), "Final")


class PlayoffFixtures(Fixtures):
    def make_base(self):
        super().make_base()
        self.charlie = Team.objects.create(name="Charlie")
        self.delta = Team.objects.create(name="Delta")

    def match(self, team1, team2, days_ago=1, **kwargs):
        return Match.objects.create(
            team1=team1,
            team2=team2,
            date=timezone.now() - timedelta(days=days_ago),
            season=kwargs.pop("season", self.season),
            competition=kwargs.pop("competition", self.competition),
            **kwargs,
        )

    def bracket(self, team_count=4, **kwargs):
        return PlayoffBracket.objects.create(
            competition=kwargs.pop("competition", self.competition),
            season=kwargs.pop("season", self.season),
            team_count=team_count,
        )


@admin_settings
class PlayoffAdminTests(PlayoffFixtures, TestCase):
    def setUp(self):
        self.make_base()
        self.client = dev_client()

    def scope(self):
        return {"competition_id": str(self.competition.id), "season_id": str(self.season.id)}

    def save(self, team_count):
        return self.client.post(
            reverse("save_playoff_bracket"), {**self.scope(), "team_count": team_count},
            format="json",
        )

    def set_slot(self, bracket, round_number, position, **data):
        return self.client.put(
            reverse("set_playoff_slot", args=[bracket.id]),
            {"round": round_number, "position": position, **data},
            format="json",
        )

    def test_create_get_and_delete(self):
        self.assertIsNone(
            self.client.get(reverse("get_playoff_bracket"), self.scope()).json()["bracket"]
        )
        response = self.save(6)
        self.assertEqual(response.status_code, 201, response.content)
        bracket = response.json()["bracket"]
        self.assertEqual(
            (bracket["team_count"], bracket["rounds"], bracket["byes_needed"]), (6, 3, 2)
        )
        self.assertEqual(bracket["round_names"], ["Quarterfinals", "Semifinals", "Final"])

        got = self.client.get(reverse("get_playoff_bracket"), self.scope()).json()
        self.assertEqual(got["bracket"]["id"], bracket["id"])

        match = self.match(self.alpha, self.bravo)
        response = self.client.delete(reverse("delete_playoff_bracket", args=[bracket["id"]]))
        self.assertEqual(response.status_code, 200)
        self.assertFalse(PlayoffBracket.objects.exists())
        self.assertTrue(Match.objects.filter(id=match.id).exists())

    def test_team_count_validation(self):
        for value in (1, 65, "8", 2.5, True, None):
            self.assertEqual(self.save(value).status_code, 400, value)

    def test_resizing_removes_slots_that_no_longer_fit(self):
        bracket = self.bracket(8)
        first = self.match(self.alpha, self.bravo)
        PlayoffSlot.objects.create(bracket=bracket, round=1, position=1, match=first)
        PlayoffSlot.objects.create(bracket=bracket, round=1, position=4, bye_team=self.delta)
        PlayoffSlot.objects.create(
            bracket=bracket, round=3, position=1, match=self.match(self.alpha, self.charlie)
        )

        # 8 -> 4 teams: round 1 has 2 slots and the final is round 2
        response = self.save(4)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["slots_removed"], 2)
        self.assertEqual(
            list(bracket.slots.values_list("round", "position")), [(1, 1)]
        )

    def test_set_match_bye_and_replace_bye(self):
        bracket = self.bracket(3)
        match = self.match(self.alpha, self.bravo)

        response = self.set_slot(bracket, 1, 1, match_id=str(match.id))
        self.assertEqual(response.status_code, 200, response.content)
        response = self.set_slot(bracket, 1, 2, bye_team_id=str(self.charlie.id))
        slots = response.json()["bracket"]["slots"]
        self.assertEqual(slots[0]["match"]["team1"]["name"], "Alpha")
        self.assertEqual(slots[1]["bye_team"]["name"], "Charlie")
        self.assertIsNone(slots[1]["match"])

        # A bye is replaced by an existing match later
        later = self.match(self.charlie, self.delta)
        self.set_slot(bracket, 1, 2, match_id=str(later.id))
        slot = bracket.slots.get(round=1, position=2)
        self.assertEqual((slot.match, slot.bye_team), (later, None))

        # Neither clears the slot
        self.set_slot(bracket, 1, 2)
        self.assertFalse(bracket.slots.filter(round=1, position=2).exists())

    def test_slot_validation(self):
        bracket = self.bracket(4)
        match = self.match(self.alpha, self.bravo)
        self.set_slot(bracket, 1, 1, match_id=str(match.id))

        response = self.set_slot(bracket, 2, 1, match_id=str(match.id))
        self.assertEqual(response.status_code, 400)
        self.assertIn("Semifinals #1", response.json()["error"])
        # Re-saving the same slot with its own match is fine
        self.assertEqual(self.set_slot(bracket, 1, 1, match_id=str(match.id)).status_code, 200)

        self.assertEqual(
            self.set_slot(bracket, 2, 1, bye_team_id=str(self.alpha.id)).status_code, 400
        )
        self.assertEqual(
            self.set_slot(
                bracket, 1, 2, match_id=str(match.id), bye_team_id=str(self.alpha.id)
            ).status_code,
            400,
        )
        for round_number, position in ((0, 1), (3, 1), (1, 3), (2, 2), ("1", 1)):
            self.assertEqual(
                self.set_slot(bracket, round_number, position).status_code, 400,
                (round_number, position),
            )
        self.assertEqual(self.set_slot(bracket, 1, 2, match_id="nope").status_code, 400)
        self.assertEqual(self.set_slot(bracket, 1, 2, bye_team_id="nope").status_code, 400)

    def test_candidate_matches(self):
        other = Competition.objects.create(name="League Playoffs")
        newer = self.match(self.alpha, self.bravo, days_ago=1, competition=other)
        older = self.match(self.charlie, self.delta, days_ago=5)
        self.match(self.alpha, self.charlie, season=past_season())

        url = reverse("list_playoff_candidate_matches")
        everything = self.client.get(url, {"season_id": str(self.season.id)}).json()
        self.assertEqual(
            [m["id"] for m in everything["matches"]], [str(newer.id), str(older.id)]
        )
        self.assertEqual(everything["matches"][0]["competition_name"], "League Playoffs")
        only = self.client.get(url, self.scope()).json()
        self.assertEqual([m["id"] for m in only["matches"]], [str(older.id)])
        self.assertEqual(self.client.get(url).status_code, 400)

    def test_requires_admin(self):
        response = APIClient().get(reverse("get_playoff_bracket"), self.scope())
        self.assertEqual(response.status_code, 401)
        client, patcher = token_client({"role": "base"})
        self.addCleanup(patcher.stop)
        response = client.post(
            reverse("save_playoff_bracket"), {**self.scope(), "team_count": 4}, format="json"
        )
        self.assertEqual(response.status_code, 403)


class PublicPlayoffTests(PlayoffFixtures, TestCase):
    def setUp(self):
        self.make_base()

    def standings(self):
        return APIClient().get(
            reverse("public_league_standings"),
            {"season_id": str(self.season.id), "competition_name": "league"},
        ).json()

    def test_no_bracket(self):
        self.assertIsNone(self.standings()["playoffs"])

    def test_bracket_in_standings(self):
        # Re-imports can duplicate a competition under the same name
        duplicate = Competition.objects.create(name="League")
        bracket = self.bracket(4, competition=duplicate)
        final = self.match(self.alpha, self.bravo, winner=self.alpha, status="completed")
        PlayoffSlot.objects.create(bracket=bracket, round=2, position=1, match=final)
        PlayoffSlot.objects.create(bracket=bracket, round=1, position=1, bye_team=self.charlie)

        playoffs = self.standings()["playoffs"]
        self.assertEqual(playoffs["round_names"], ["Semifinals", "Final"])
        self.assertEqual([(s["round"], s["position"]) for s in playoffs["slots"]], [(1, 1), (2, 1)])
        self.assertEqual(playoffs["slots"][1]["match"]["winner_id"], str(self.alpha.id))

    def test_deleted_match_or_team_empties_the_slot(self):
        bracket = self.bracket(4)
        match = self.match(self.alpha, self.bravo)
        PlayoffSlot.objects.create(bracket=bracket, round=1, position=1, match=match)
        PlayoffSlot.objects.create(bracket=bracket, round=1, position=2, bye_team=self.delta)
        match.delete()
        self.delta.delete()
        self.assertEqual(self.standings()["playoffs"]["slots"], [])


@admin_settings
class MergeTeamsPlayoffTests(PlayoffFixtures, TestCase):
    def setUp(self):
        self.make_base()

    def test_merge_moves_byes(self):
        bracket = self.bracket(3)
        slot = PlayoffSlot.objects.create(bracket=bracket, round=1, position=1, bye_team=self.bravo)
        response = dev_client().post(
            reverse("merge_teams"),
            {"primary_team_id": str(self.alpha.id), "secondary_team_id": str(self.bravo.id)},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        slot.refresh_from_db()
        self.assertEqual(slot.bye_team, self.alpha)
