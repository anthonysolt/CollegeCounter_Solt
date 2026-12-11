"""Admin choice of the competitions each league standings page lists."""

import logging

from django.db import transaction
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..middleware import firebase_auth_required
from ..models import Competition, StandingsPageCompetition
from .groups import _error

logger = logging.getLogger(__name__)


def _page_names(league):
    return list(
        StandingsPageCompetition.objects.filter(league=league).values_list(
            "competition_name", flat=True
        )
    )


def _validate_names(names):
    """
    Check competition_names is a list of existing competitions' names, each
    listed once (ignoring case). Returns (clean_names, error_response).
    """
    if not isinstance(names, list):
        return None, _error("competition_names must be a list")
    clean = []
    seen = set()
    for name in names:
        if not isinstance(name, str) or not name.strip():
            return None, _error("competition_names contains an empty name")
        name = name.strip()
        if name.lower() in seen:
            return None, _error(f'"{name}" is listed more than once')
        seen.add(name.lower())
        clean.append(name)

    existing = {
        name.strip().lower()
        for name in Competition.objects.values_list("name", flat=True)
    }
    missing = [name for name in clean if name.lower() not in existing]
    if missing:
        return None, _error(f"Competitions not found: {', '.join(missing)}")
    return clean, None


@api_view(["GET", "PUT"])
@firebase_auth_required(min_role="admin")
def standings_page(request, league):
    """
    GET: the competition names a league's standings page lists, in order.
    PUT {"competition_names": [...]}: replace that list.
    """
    if request.method == "PUT":
        names, error = _validate_names(request.data.get("competition_names"))
        if error:
            return error
        with transaction.atomic():
            StandingsPageCompetition.objects.filter(league=league).delete()
            StandingsPageCompetition.objects.bulk_create(
                StandingsPageCompetition(
                    league=league, competition_name=name, order=index
                )
                for index, name in enumerate(names)
            )
        logger.info("Standings page %s now lists: %s", league, names)
    return Response(
        {"league": league, "competition_names": _page_names(league)},
        status=status.HTTP_200_OK,
    )
