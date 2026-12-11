"""Admin management of playoff brackets (shown on League Standings)."""

import logging

from django.db import transaction
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..middleware import firebase_auth_required
from ..models import Match, PlayoffBracket, PlayoffSlot, Season, Team
from ..playoffs import (
    MAX_TEAMS,
    MIN_TEAMS,
    bracket_rounds,
    round_name,
    serialize_bracket,
    serialize_match,
    slots_in_round,
)
from .groups import _competition_and_season, _error, _parse_uuid

logger = logging.getLogger(__name__)

# Most recent matches offered when picking one for a slot
CANDIDATE_MATCH_LIMIT = 500


def _get(model, value):
    """The model row with this ID, or None for a missing or malformed ID."""
    row_id = _parse_uuid(value)
    return model.objects.filter(id=row_id).first() if row_id else None


def _slot_fits(rounds, round_number, position):
    return (
        isinstance(round_number, int)
        and isinstance(position, int)
        and 1 <= round_number <= rounds
        and 1 <= position <= slots_in_round(rounds, round_number)
    )


@api_view(["GET"])
@firebase_auth_required(min_role="admin")
def get_playoff_bracket(request):
    """
    A competition season's bracket, or null.

    Query Parameters:
    - competition_id: Competition ID (required)
    - season_id: Season ID (required)
    """
    competition, season, error = _competition_and_season(request.query_params)
    if error:
        return error
    bracket = PlayoffBracket.objects.filter(competition=competition, season=season).first()
    return Response({"bracket": serialize_bracket(bracket) if bracket else None})


@api_view(["POST"])
@firebase_auth_required(min_role="admin")
def save_playoff_bracket(request):
    """
    Create a competition season's bracket, or resize it. Shrinking removes
    the slots that no longer fit.

    Expected request format:
    {
        "competition_id": "uuid",
        "season_id": "uuid",
        "team_count": 8 // 2-64
    }
    """
    data = request.data
    competition, season, error = _competition_and_season(data)
    if error:
        return error
    team_count = data.get("team_count")
    if (
        isinstance(team_count, bool)
        or not isinstance(team_count, int)
        or not MIN_TEAMS <= team_count <= MAX_TEAMS
    ):
        return _error(f"team_count must be a whole number from {MIN_TEAMS} to {MAX_TEAMS}")

    with transaction.atomic():
        bracket, created = PlayoffBracket.objects.get_or_create(
            competition=competition, season=season, defaults={"team_count": team_count}
        )
        removed = 0
        if not created and bracket.team_count != team_count:
            bracket.team_count = team_count
            bracket.save(update_fields=["team_count"])
            rounds = bracket_rounds(team_count)
            stale = [
                slot.id
                for slot in bracket.slots.all()
                if not _slot_fits(rounds, slot.round, slot.position)
            ]
            removed, _ = PlayoffSlot.objects.filter(id__in=stale).delete()

    logger.info(
        f"{'Created' if created else 'Saved'} {bracket} for {team_count} teams"
        f" ({removed} slots removed)"
    )
    return Response(
        {"bracket": serialize_bracket(bracket), "slots_removed": removed},
        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
    )


@api_view(["DELETE"])
@firebase_auth_required(min_role="admin")
def delete_playoff_bracket(request, bracket_id):
    """Delete a bracket and its slots. The matches themselves are kept."""
    bracket = PlayoffBracket.objects.filter(id=bracket_id).select_related(
        "competition", "season"
    ).first()
    if not bracket:
        return _error(f"Bracket with ID {bracket_id} not found", status.HTTP_404_NOT_FOUND)
    name = str(bracket)
    bracket.delete()
    logger.info(f"Deleted {name}")
    return Response({"message": f"Deleted {name}"})


@api_view(["PUT"])
@firebase_auth_required(min_role="admin")
def set_playoff_slot(request, bracket_id):
    """
    Fill or clear one slot of a bracket.

    Expected request format:
    {
        "round": 1,             // 1 is the first round
        "position": 2,          // 1 is the top of the round
        "match_id": "uuid",     // An existing match for the slot, or
        "bye_team_id": "uuid"   // a team that advances without one (round 1)
    }

    Give one of match_id and bye_team_id; neither clears the slot. Setting a
    match on a bye replaces the bye.
    """
    bracket = PlayoffBracket.objects.filter(id=bracket_id).select_related(
        "competition", "season"
    ).first()
    if not bracket:
        return _error(f"Bracket with ID {bracket_id} not found", status.HTTP_404_NOT_FOUND)

    data = request.data
    round_number, position = data.get("round"), data.get("position")
    rounds = bracket_rounds(bracket.team_count)
    if not _slot_fits(rounds, round_number, position):
        return _error("round and position must be a slot in this bracket")

    match_id, bye_team_id = data.get("match_id"), data.get("bye_team_id")
    if match_id and bye_team_id:
        return _error("Give match_id or bye_team_id, not both")

    match = bye_team = None
    if match_id:
        match = _get(Match, match_id)
        if not match:
            return _error("Match not found")
        taken = (
            bracket.slots.filter(match=match)
            .exclude(round=round_number, position=position)
            .first()
        )
        if taken:
            return _error(
                f"That match is already in {round_name(rounds, taken.round)} "
                f"#{taken.position}"
            )
    elif bye_team_id:
        if round_number != 1:
            return _error("Byes can only be in the first round")
        bye_team = _get(Team, bye_team_id)
        if not bye_team:
            return _error("Team not found")

    with transaction.atomic():
        if match is None and bye_team is None:
            bracket.slots.filter(round=round_number, position=position).delete()
        else:
            PlayoffSlot.objects.update_or_create(
                bracket=bracket,
                round=round_number,
                position=position,
                defaults={"match": match, "bye_team": bye_team},
            )

    logger.info(f"Set {bracket} R{round_number} #{position}")
    return Response({"bracket": serialize_bracket(bracket)})


@api_view(["GET"])
@firebase_auth_required(min_role="admin")
def list_playoff_candidate_matches(request):
    """
    Matches that can fill a bracket slot: a season's matches, newest first
    (at most CANDIDATE_MATCH_LIMIT). Playoff matches are often imported as
    their own competition, so the competition filter is optional.

    Query Parameters:
    - season_id: Season ID (required)
    - competition_id: Only this competition's matches (optional)
    """
    season_id = _parse_uuid(request.query_params.get("season_id"))
    if not season_id:
        return _error("Valid season_id is required")
    if not Season.objects.filter(id=season_id).exists():
        return _error("Season not found", status.HTTP_404_NOT_FOUND)

    matches = Match.objects.filter(season_id=season_id)
    competition_param = request.query_params.get("competition_id")
    if competition_param:
        competition_id = _parse_uuid(competition_param)
        if not competition_id:
            return _error("Invalid competition_id")
        matches = matches.filter(competition_id=competition_id)

    matches = matches.select_related("team1", "team2", "competition").order_by("-date")[
        :CANDIDATE_MATCH_LIMIT
    ]
    return Response({"matches": [serialize_match(match) for match in matches]})
