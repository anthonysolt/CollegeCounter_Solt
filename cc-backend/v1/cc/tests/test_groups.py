"""League groups: admin management, standings and the public endpoint."""

from datetime import timedelta

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from cc.models import Competition, Group, Match, Participant, Team
from cc.standings import compute_group_standings, match_maps_and_rounds

from .helpers import Fixtures, admin_settings, dev_client, past_season, token_client


class GroupFixtures(Fixtures):
    def make_base(self):
        super().make_base()
        self.charlie = Team.objects.create(name="Charlie")
        self.delta = Team.objects.create(name="Delta")
        for team in (self.alpha, self.bravo, self.charlie, self.delta):
            Participant.objects.create(
                team=team, competition=self.competition, season=self.season
            )

    def match(self, team1, team2, winner, status="completed", **kwargs):
        return Match.objects.create(
            team1=team1,
            team2=team2,
            winner=winner,
            status=status,
            date=kwargs.pop("date", timezone.now() - timedelta(days=1)),
            season=kwargs.pop("season", self.season),
            competition=kwargs.pop("competition", self.competition),
            **kwargs,
        )

    def group(self, name, teams, **kwargs):
        group = Group.objects.create(
            name=name,
            competition=kwargs.pop("competition", self.competition),
            season=kwargs.pop("season", self.season),
            **kwargs,
        )
        group.teams.set(teams)
        return group


@admin_settings
class GroupAdminTests(GroupFixtures, TestCase):
    def setUp(self):
        self.make_base()
        self.client = dev_client()

    def scope(self):
        return {"competition_id": str(self.competition.id), "season_id": str(self.season.id)}

    def create(self, **data):
        payload = {"name": "Group A", **self.scope(), "team_ids": []}
        payload.update(data)
        return self.client.post(reverse("create_group"), payload, format="json")

    def test_create_and_list(self):
        response = self.create(
            team_ids=[str(self.alpha.id), str(self.bravo.id)], tiebreaker="necc"
        )
        self.assertEqual(response.status_code, 201, response.content)
        group = response.json()["group"]
        self.assertEqual(group["name"], "Group A")
        self.assertEqual(group["tiebreaker"], "necc")
        self.assertEqual([t["name"] for t in group["teams"]], ["Alpha", "Bravo"])

        listed = self.client.get(reverse("list_groups"), self.scope()).json()["groups"]
        self.assertEqual([g["id"] for g in listed], [group["id"]])

    def test_tiebreaker_defaults_to_overall_record(self):
        response = self.create()
        self.assertEqual(response.json()["group"]["tiebreaker"], "overall_record")

    def test_create_validation(self):
        self.assertEqual(self.create(name="  ").status_code, 400)
        self.assertEqual(self.create(tiebreaker="coin_flip").status_code, 400)
        self.assertEqual(self.create(team_ids=["nope"]).status_code, 400)
        self.assertEqual(self.create(team_ids="nope").status_code, 400)
        self.assertEqual(self.create(season_id="nope").status_code, 400)
        self.assertEqual(Group.objects.count(), 0)

    def test_duplicate_name_is_rejected(self):
        self.create()
        response = self.create(name="group a")
        self.assertEqual(response.status_code, 400)
        self.assertIn("already exists", response.json()["error"])

    def test_same_name_in_another_season_is_allowed(self):
        self.create()
        response = self.create(season_id=str(past_season().id))
        self.assertEqual(response.status_code, 201, response.content)

    def test_team_can_only_be_in_one_group(self):
        self.create(team_ids=[str(self.alpha.id)])
        response = self.create(name="Group B", team_ids=[str(self.alpha.id)])
        self.assertEqual(response.status_code, 400)
        self.assertIn("Alpha (Group A)", response.json()["error"])
        self.assertEqual(Group.objects.count(), 1)

    def test_update(self):
        group = self.group("Group A", [self.alpha])
        self.group("Group B", [self.bravo])
        url = reverse("update_group", args=[group.id])

        response = self.client.patch(
            url,
            {
                "name": "Renamed",
                "tiebreaker": "necc",
                "team_ids": [str(self.alpha.id), str(self.charlie.id)],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        group.refresh_from_db()
        self.assertEqual((group.name, group.tiebreaker), ("Renamed", "necc"))
        self.assertEqual(set(group.teams.all()), {self.alpha, self.charlie})

        # Bravo belongs to Group B; the group's own teams don't conflict
        response = self.client.patch(
            url, {"team_ids": [str(self.alpha.id), str(self.bravo.id)]}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            self.client.patch(url, {"name": "group b"}, format="json").status_code, 400
        )
        self.assertEqual(set(group.teams.all()), {self.alpha, self.charlie})

    def test_delete(self):
        group = self.group("Group A", [self.alpha])
        response = self.client.delete(reverse("delete_group", args=[group.id]))
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Group.objects.exists())
        self.assertTrue(Team.objects.filter(id=self.alpha.id).exists())
        response = self.client.delete(reverse("delete_group", args=[group.id]))
        self.assertEqual(response.status_code, 404)

    def test_candidate_teams_mark_grouped_teams(self):
        group = self.group("Group A", [self.alpha])
        echo = Team.objects.create(name="Echo")
        self.match(echo, self.bravo, echo)  # in the league by its matches alone
        Team.objects.create(name="Elsewhere")

        teams = self.client.get(
            reverse("list_group_candidate_teams"), self.scope()
        ).json()["teams"]
        self.assertEqual(
            [t["name"] for t in teams], ["Alpha", "Bravo", "Charlie", "Delta", "Echo"]
        )
        self.assertEqual(teams[0]["group_id"], str(group.id))
        self.assertEqual(teams[0]["group_name"], "Group A")
        self.assertIsNone(teams[1]["group_id"])

    def test_requires_admin(self):
        response = APIClient().get(reverse("list_groups"), self.scope())
        self.assertEqual(response.status_code, 401)
        client, patcher = token_client({"role": "base"})
        self.addCleanup(patcher.stop)
        response = client.post(
            reverse("create_group"), {"name": "x", **self.scope()}, format="json"
        )
        self.assertEqual(response.status_code, 403)


class StandingsTests(GroupFixtures, TestCase):
    def setUp(self):
        self.make_base()

    def records(self, group):
        return [
            (row["seed"], row["team"]["name"], row["wins"], row["losses"])
            for row in compute_group_standings(group)
        ]

    def test_counts_completed_league_matches_this_season(self):
        group = self.group("Group A", [self.alpha, self.bravo, self.charlie])
        self.match(self.alpha, self.bravo, self.alpha)
        self.match(self.alpha, self.charlie, self.alpha)
        # Opponents outside the group still count
        self.match(self.bravo, self.delta, self.bravo)
        # Not counted: unfinished, no winner, another competition or season
        self.match(self.charlie, self.bravo, None, status="scheduled")
        self.match(self.charlie, self.bravo, None)
        self.match(
            self.charlie, self.alpha, self.charlie,
            competition=Competition.objects.create(name="Cup"),
        )
        self.match(self.charlie, self.alpha, self.charlie, season=past_season())

        self.assertEqual(
            self.records(group),
            [(1, "Alpha", 2, 0), (2, "Bravo", 1, 1), (3, "Charlie", 0, 1)],
        )

    def test_identical_records_share_a_seed(self):
        group = self.group("Group A", [self.alpha, self.bravo, self.charlie, self.delta])
        self.match(self.bravo, self.delta, self.bravo)
        self.match(self.alpha, self.charlie, self.alpha)
        self.assertEqual(
            self.records(group),
            [(1, "Alpha", 1, 0), (1, "Bravo", 1, 0), (3, "Charlie", 0, 1), (3, "Delta", 0, 1)],
        )

    def necc_group(self):
        return self.group(
            "NECC", [self.alpha, self.bravo, self.charlie, self.delta], tiebreaker="necc"
        )

    def test_necc_breaks_ties_on_map_differential(self):
        group = self.necc_group()
        self.match(self.bravo, self.delta, self.bravo, score_team1=2, score_team2=1)
        self.match(self.alpha, self.charlie, self.alpha, score_team1=2, score_team2=0)
        self.assertEqual(
            self.records(group),
            [(1, "Alpha", 1, 0), (2, "Bravo", 1, 0), (3, "Delta", 0, 1), (4, "Charlie", 0, 1)],
        )
        # Overall record leaves the same teams tied
        group.tiebreaker = "overall_record"
        self.assertEqual([r[0] for r in self.records(group)], [1, 1, 3, 3])

    def test_necc_then_round_differential_from_single_map_scores(self):
        group = self.necc_group()
        self.match(self.bravo, self.delta, self.bravo, score_team1=13, score_team2=11)
        self.match(self.charlie, self.alpha, self.alpha, score_team1=5, score_team2=13)
        self.assertEqual(
            [r[1] for r in self.records(group)], ["Alpha", "Bravo", "Delta", "Charlie"]
        )

    def test_necc_counts_forfeits_as_2_0_and_26_0(self):
        group = self.necc_group()
        # 0-0 with a winner is a forfeit: same map diff as a 2-0, more rounds
        self.match(self.bravo, self.delta, self.bravo, score_team1=2, score_team2=0)
        self.match(self.alpha, self.charlie, self.alpha, score_team1=0, score_team2=0)
        self.assertEqual(
            [r[1] for r in self.records(group)], ["Alpha", "Bravo", "Delta", "Charlie"]
        )

    def test_necc_level_on_everything_share_a_seed(self):
        group = self.necc_group()
        self.match(self.alpha, self.charlie, self.alpha, score_team1=2, score_team2=1)
        self.match(self.bravo, self.delta, self.bravo, score_team1=2, score_team2=1)
        self.assertEqual([r[0] for r in self.records(group)], [1, 1, 3, 3])

    def test_match_maps_and_rounds(self):
        self.assertEqual(match_maps_and_rounds(2, 1, True), ((2, 1), (0, 0)))
        self.assertEqual(match_maps_and_rounds(13, 8, True), ((1, 0), (13, 8)))
        self.assertEqual(match_maps_and_rounds(14, 16, False), ((0, 1), (14, 16)))
        self.assertEqual(match_maps_and_rounds(0, 0, True), ((2, 0), (26, 0)))
        self.assertEqual(match_maps_and_rounds(0, 0, False), ((0, 2), (0, 26)))

    def test_empty_group(self):
        self.assertEqual(self.records(self.group("Empty", [])), [])


class PublicLeagueStandingsTests(GroupFixtures, TestCase):
    def setUp(self):
        self.make_base()
        self.client = APIClient()

    def get(self, **params):
        return self.client.get(reverse("public_league_standings"), params)

    def test_standings(self):
        self.competition.url = "https://example.com/league"
        self.competition.playoff_spots = 2
        self.competition.save()
        self.group("Group B", [self.charlie, self.delta])
        self.group("Group A", [self.alpha, self.bravo], tiebreaker="necc")
        self.match(self.alpha, self.bravo, self.alpha)

        response = self.get(season_id=str(self.season.id), competition_name="LEAGUE")
        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        self.assertEqual(body["url"], "https://example.com/league")
        self.assertEqual(body["playoff_spots"], 2)
        self.assertEqual(body["season"]["name"], "Current Season")
        self.assertEqual([g["name"] for g in body["groups"]], ["Group A", "Group B"])
        self.assertEqual(body["groups"][0]["tiebreaker"], "necc")
        top = body["groups"][0]["standings"][0]
        self.assertEqual((top["seed"], top["team"]["name"], top["wins"]), (1, "Alpha", 1))

    def test_groups_of_same_named_competitions_count(self):
        # Re-imports can duplicate a competition under the same name
        duplicate = Competition.objects.create(
            name="league", url="https://example.com/x", playoff_spots=4
        )
        self.group("Group A", [self.alpha])
        self.group("Group B", [self.bravo], competition=duplicate)
        self.group("Old", [self.charlie], season=past_season())

        body = self.get(season_id=str(self.season.id), competition_name="League").json()
        self.assertEqual([g["name"] for g in body["groups"]], ["Group A", "Group B"])
        self.assertEqual(body["url"], "https://example.com/x")
        self.assertEqual(body["playoff_spots"], 4)

    def test_no_groups(self):
        body = self.get(season_id=str(self.season.id), competition_name="League").json()
        self.assertEqual(
            (body["groups"], body["url"], body["playoff_spots"]), ([], None, None)
        )

    def test_errors(self):
        self.assertEqual(self.get(competition_name="League").status_code, 400)
        self.assertEqual(self.get(season_id=str(self.season.id)).status_code, 400)
        self.assertEqual(
            self.get(season_id="nope", competition_name="League").status_code, 400
        )
        missing = "00000000-0000-0000-0000-000000000000"
        self.assertEqual(
            self.get(season_id=missing, competition_name="League").status_code, 404
        )
