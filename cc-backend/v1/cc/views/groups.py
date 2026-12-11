"""Admin management of league groups (the divisions on League Standings)."""

import logging
import uuid

from django.db import transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..middleware import firebase_auth_required
from ..models import Competition, Group, Match, Participant, Season, Team

logger = logging.getLogger(__name__)

TIEBREAKERS = {value for value, _ in Group.TIEBREAKER_CHOICES}


def _error(message, code=status.HTTP_400_BAD_REQUEST):
    return Response({"error": message}, status=code)


def _parse_uuid(value):
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


def _serialize_group(group):
    return {
        "id": str(group.id),
        "name": group.name,
        "competition_id": str(group.competition_id),
        "season_id": str(group.season_id),
        "tiebreaker": group.tiebreaker,
        "teams": [
            {"id": str(team.id), "name": team.name, "picture": team.picture}
            for team in sorted(group.teams.all(), key=lambda t: t.name.lower())
        ],
    }


def _competition_and_season(params):
    """
    Look up the competition and season named by competition_id/season_id in
    `params`. Returns (competition, season, error_response).
    """
    competition_id = _parse_uuid(params.get("competition_id"))
    season_id = _parse_uuid(params.get("season_id"))
    if not competition_id or not season_id:
        return None, None, _error("Valid competition_id and season_id are required")
    competition = Competition.objects.filter(id=competition_id).first()
    if not competition:
        return None, None, _error("Competition not found", status.HTTP_404_NOT_FOUND)
    season = Season.objects.filter(id=season_id).first()
    if not season:
        return None, None, _error("Season not found", status.HTTP_404_NOT_FOUND)
    return competition, season, None


def _validate_teams(team_ids, competition, season, exclude_group=None):
    """
    Resolve team_ids to teams, checking none of them already belongs to another
    group of this competition and season. Returns (teams, error_response).
    """
    if not isinstance(team_ids, list):
        return None, _error("team_ids must be a list")
    parsed = [_parse_uuid(team_id) for team_id in team_ids]
    if any(team_id is None for team_id in parsed):
        return None, _error("team_ids contains an invalid ID")
    parsed = list(dict.fromkeys(parsed))

    teams = list(Team.objects.filter(id__in=parsed))
    if len(teams) != len(parsed):
        found = {team.id for team in teams}
        missing = [str(team_id) for team_id in parsed if team_id not in found]
        return None, _error(f"Teams not found: {', '.join(missing)}")

    taken = Group.teams.through.objects.filter(
        team_id__in=parsed,
        group__competition=competition,
        group__season=season,
    ).select_related("team", "group")
    if exclude_group is not None:
        taken = taken.exclude(group=exclude_group)
    conflicts = [f"{row.team.name} ({row.group.name})" for row in taken]
    if conflicts:
        return None, _error(
            f"Teams already in another group: {', '.join(sorted(conflicts))}"
        )
    return teams, None


def _validate_name(name, competition, season, exclude_group=None):
    """Returns (clean_name, error_response)."""
    if not isinstance(name, str) or not name.strip():
        return None, _error("name is required")
    name = name.strip()
    if len(name) > 100:
        return None, _error("name must be 100 characters or fewer")
    duplicates = Group.objects.filter(
        competition=competition, season=season, name__iexact=name
    )
    if exclude_group is not None:
        duplicates = duplicates.exclude(id=exclude_group.id)
    if duplicates.exists():
        return None, _error(f'A group named "{name}" already exists')
    return name, None


@api_view(["GET"])
@firebase_auth_required(min_role="admin")
def list_groups(request):
    """
    List the groups of a competition's season.

    Query Parameters:
    - competition_id: Competition ID (required)
    - season_id: Season ID (required)
    """
    competition, season, error = _competition_and_season(request.query_params)
    if error:
        return error
    groups = Group.objects.filter(competition=competition, season=season).prefetch_related(
        "teams"
    )
    return Response({"groups": [_serialize_group(group) for group in groups]})


@api_view(["GET"])
@firebase_auth_required(min_role="admin")
def list_group_candidate_teams(request):
    """
    Teams that can be put in a group of a competition's season: those with a
    participant entry or a match in that competition and season. Teams already
    in a group carry its group_id and group_name; others have null.

    Query Parameters:
    - competition_id: Competition ID (required)
    - season_id: Season ID (required)
    """
    competition, season, error = _competition_and_season(request.query_params)
    if error:
        return error

    team_ids = set(
        Participant.objects.filter(
            competition=competition, team__isnull=False
        )
        .filter(Q(season=season) | Q(season__isnull=True))
        .values_list("team_id", flat=True)
    )
    for team1_id, team2_id in Match.objects.filter(
        competition=competition, season=season
    ).values_list("team1_id", "team2_id"):
        team_ids.update((team1_id, team2_id))

    # Grouped teams always show, even if their matches have since moved away
    grouped = {
        row.team_id: row.group
        for row in Group.teams.through.objects.filter(
            group__competition=competition, group__season=season
        ).select_related("group")
    }
    team_ids.update(grouped)

    teams = Team.objects.filter(id__in=team_ids).order_by("name")
    return Response(
        {
            "teams": [
                {
                    "id": str(team.id),
                    "name": team.name,
                    "picture": team.picture,
                    "school_name": team.school_name,
                    "group_id": str(grouped[team.id].id) if team.id in grouped else None,
                    "group_name": grouped[team.id].name if team.id in grouped else None,
                }
                for team in teams
            ]
        }
    )


@api_view(["POST"])
@firebase_auth_required(min_role="admin")
def create_group(request):
    """
    Create a group.

    Expected request format:
    {
        "name": "Group A",
        "competition_id": "uuid",
        "season_id": "uuid",
        "team_ids": ["uuid", ...],              // Optional
        "tiebreaker": "overall_record" | "necc" // Optional, default overall_record
    }
    """
    data = request.data
    competition, season, error = _competition_and_season(data)
    if error:
        return error
    name, error = _validate_name(data.get("name"), competition, season)
    if error:
        return error
    tiebreaker = data.get("tiebreaker") or "overall_record"
    if tiebreaker not in TIEBREAKERS:
        return _error(f"tiebreaker must be one of: {', '.join(sorted(TIEBREAKERS))}")

    with transaction.atomic():
        teams, error = _validate_teams(data.get("team_ids", []), competition, season)
        if error:
            return error
        group = Group.objects.create(
            name=name, competition=competition, season=season, tiebreaker=tiebreaker
        )
        group.teams.set(teams)

    logger.info(f"Created group {group} with {len(teams)} teams")
    return Response(
        {"group": _serialize_group(group)}, status=status.HTTP_201_CREATED
    )


@api_view(["PATCH"])
@firebase_auth_required(min_role="admin")
def update_group(request, group_id):
    """
    Update a group's name, teams or tiebreaker. Fields left out are unchanged;
    team_ids replaces the whole team list.
    """
    group = Group.objects.filter(id=group_id).select_related("competition", "season").first()
    if not group:
        return _error(f"Group with ID {group_id} not found", status.HTTP_404_NOT_FOUND)
    data = request.data

    with transaction.atomic():
        if "name" in data:
            name, error = _validate_name(
                data.get("name"), group.competition, group.season, exclude_group=group
            )
            if error:
                return error
            group.name = name
        if "tiebreaker" in data:
            if data.get("tiebreaker") not in TIEBREAKERS:
                return _error(
                    f"tiebreaker must be one of: {', '.join(sorted(TIEBREAKERS))}"
                )
            group.tiebreaker = data["tiebreaker"]
        teams = None
        if "team_ids" in data:
            teams, error = _validate_teams(
                data.get("team_ids"), group.competition, group.season, exclude_group=group
            )
            if error:
                return error
        group.save()
        if teams is not None:
            group.teams.set(teams)

    logger.info(f"Updated group {group}")
    return Response({"group": _serialize_group(group)})


@api_view(["DELETE"])
@firebase_auth_required(min_role="admin")
def delete_group(request, group_id):
    """Delete a group. Its teams become free to join another group."""
    group = Group.objects.filter(id=group_id).first()
    if not group:
        return _error(f"Group with ID {group_id} not found", status.HTTP_404_NOT_FOUND)
    name = str(group)
    group.delete()
    logger.info(f"Deleted group {name}")
    return Response({"message": f"Deleted group {name}"})
