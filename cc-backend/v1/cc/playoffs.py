"""Single-elimination playoff brackets (models.PlayoffBracket) and their shape."""

MIN_TEAMS = 2
MAX_TEAMS = 64


def bracket_rounds(team_count):
    """Rounds needed for team_count teams: the smallest n with 2**n >= team_count."""
    return max(1, (team_count - 1).bit_length())


def slots_in_round(rounds, round_number):
    """Matches in a round; the first round has half the bracket's size."""
    return 2 ** (rounds - round_number)


def byes_needed(team_count):
    """First-round spots without an opponent when team_count isn't a power of 2."""
    return 2 ** bracket_rounds(team_count) - team_count


def round_name(rounds, round_number):
    """Final, Semifinals, Quarterfinals, then "Round of N"."""
    remaining = rounds - round_number
    if remaining == 0:
        return "Final"
    if remaining == 1:
        return "Semifinals"
    if remaining == 2:
        return "Quarterfinals"
    return f"Round of {2 ** (remaining + 1)}"


def _team(team):
    return {"id": str(team.id), "name": team.name, "picture": team.picture}


def serialize_match(match):
    return {
        "id": str(match.id),
        "date": match.date.isoformat(),
        "status": match.status,
        "team1": _team(match.team1),
        "team2": _team(match.team2),
        "score_team1": match.score_team1,
        "score_team2": match.score_team2,
        "winner_id": str(match.winner_id) if match.winner_id else None,
        "competition_name": match.competition.name if match.competition else None,
    }


def serialize_bracket(bracket):
    """
    The bracket's shape and its filled slots:
    {id, team_count, rounds, byes_needed, round_names, slots: [...]}, where
    each slot is {round, position, match, bye_team} with one of the last two
    set. Slots not listed are TBD.
    """
    rounds = bracket_rounds(bracket.team_count)
    slots = bracket.slots.select_related(
        "match__team1", "match__team2", "match__competition", "bye_team"
    )
    return {
        "id": str(bracket.id),
        "team_count": bracket.team_count,
        "rounds": rounds,
        "byes_needed": byes_needed(bracket.team_count),
        "round_names": [round_name(rounds, r) for r in range(1, rounds + 1)],
        "slots": [
            {
                "round": slot.round,
                "position": slot.position,
                "match": serialize_match(slot.match) if slot.match else None,
                "bye_team": _team(slot.bye_team) if slot.bye_team else None,
            }
            for slot in slots
            # A slot whose match or team was deleted is empty again
            if slot.match or slot.bye_team
        ],
    }
