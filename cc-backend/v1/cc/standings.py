"""League standings for the groups shown on the League Standings page."""

from collections import defaultdict

from django.db.models import Q

from .models import Match

# A score this high is a single map's rounds (e.g. 13-8), not maps won (2-1)
ROUND_SCORE_MIN = 13
# The NECC counts a forfeit as a 2-0 with both maps 13-0
FORFEIT_MAPS = 2
FORFEIT_ROUNDS = FORFEIT_MAPS * 13


def match_maps_and_rounds(score_team1, score_team2, winner_is_team1):
    """
    ((maps team1, maps team2), (rounds team1, rounds team2)) for a completed
    match, from its stored scores. We don't store per-map data, so:
    - 0-0 is a forfeit, counted the NECC way: 2-0 maps, 26-0 rounds.
    - A score of 13+ is one map's rounds: a 1-0 map and those rounds.
    - Anything else is maps won (Bo1/Bo3); its rounds are unknown, so 0-0.
    """
    if score_team1 == 0 and score_team2 == 0:
        maps = (FORFEIT_MAPS, 0)
        rounds = (FORFEIT_ROUNDS, 0)
        if not winner_is_team1:
            maps, rounds = maps[::-1], rounds[::-1]
        return maps, rounds
    if max(score_team1, score_team2) >= ROUND_SCORE_MIN:
        maps = (1, 0) if winner_is_team1 else (0, 1)
        return maps, (score_team1, score_team2)
    return (score_team1, score_team2), (0, 0)


def _assign_seeds(rows, tie_key):
    """Seed sorted rows; rows with the same tie_key share a seed (1, 1, 3)."""
    previous = None
    for index, row in enumerate(rows):
        key = tie_key(row)
        if key != previous:
            seed = index + 1
            previous = key
        row["seed"] = seed
    return rows


def _overall_record(rows, stats):
    """
    Rank by record alone: most wins, then fewest losses. Teams with identical
    records share a seed; name only fixes the display order.
    """
    rows.sort(key=lambda row: (-row["wins"], row["losses"], row["team"]["name"].lower()))
    return _assign_seeds(rows, lambda row: (row["wins"], row["losses"]))


def _necc(rows, stats):
    """
    The NECC's group ranking: most match wins, then map differential, then
    round differential (see match_maps_and_rounds for how those are counted).
    Teams level on all three share a seed.
    """

    def tie_key(row):
        team = stats[row["team"]["id"]]
        return (
            row["wins"],
            team["maps_won"] - team["maps_lost"],
            team["rounds_won"] - team["rounds_lost"],
        )

    rows.sort(key=lambda row: (tuple(-v for v in tie_key(row)), row["team"]["name"].lower()))
    return _assign_seeds(rows, tie_key)


TIEBREAKERS = {
    "overall_record": _overall_record,
    "necc": _necc,
}


def compute_group_standings(group):
    """
    Standings for a group's teams, best first, as
    [{seed, team: {id, name, picture, school_name}, wins, losses, played}].

    Records count every completed match with a winner that the team played in
    the group's competition and season, whoever the opponent was.
    """
    teams = list(group.teams.all())
    team_ids = {team.id for team in teams}

    # Per team: wins, losses, maps_won, maps_lost, rounds_won, rounds_lost
    stats = defaultdict(lambda: defaultdict(int))
    if team_ids:
        matches = Match.objects.filter(
            Q(team1_id__in=team_ids) | Q(team2_id__in=team_ids),
            competition_id=group.competition_id,
            season_id=group.season_id,
            status="completed",
            winner__isnull=False,
        ).values_list("team1_id", "team2_id", "winner_id", "score_team1", "score_team2")
        for team1_id, team2_id, winner_id, score1, score2 in matches:
            maps, rounds = match_maps_and_rounds(score1, score2, winner_id == team1_id)
            for side, team_id in enumerate((team1_id, team2_id)):
                if team_id not in team_ids:
                    continue
                team = stats[str(team_id)]
                team["wins" if winner_id == team_id else "losses"] += 1
                team["maps_won"] += maps[side]
                team["maps_lost"] += maps[1 - side]
                team["rounds_won"] += rounds[side]
                team["rounds_lost"] += rounds[1 - side]

    rows = []
    for team in teams:
        team_stats = stats[str(team.id)]
        rows.append(
            {
                "seed": None,
                "team": {
                    "id": str(team.id),
                    "name": team.name,
                    "picture": team.picture,
                    "school_name": team.school_name,
                },
                "wins": team_stats["wins"],
                "losses": team_stats["losses"],
                "played": team_stats["wins"] + team_stats["losses"],
            }
        )
    rank = TIEBREAKERS.get(group.tiebreaker, _overall_record)
    return rank(rows, stats)
