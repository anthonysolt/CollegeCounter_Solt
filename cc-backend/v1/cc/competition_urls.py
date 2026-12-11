"""Helpers for a competition's home platform URL (its "original platform" page)."""

from django.core.exceptions import ValidationError
from django.core.validators import URLValidator

_validate_url = URLValidator(schemes=["http", "https"])


def clean_competition_url(value):
    """
    Normalize a competition URL from a request. Blank or missing values become
    None (no link); anything else must be an http(s) URL or ValueError is raised.
    """
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("url must be a string")
    value = value.strip()
    if not value:
        return None
    if len(value) > 200:  # URLField's default max_length
        raise ValueError("url is too long")
    try:
        _validate_url(value)
    except ValidationError:
        raise ValueError("url is invalid")
    return value


def default_competition_url(platform, source_id):
    """
    The league page we can build from an import source, or None when the
    platform's URLs can't be derived from the ID alone.
    """
    if platform == "faceit" and source_id:
        return f"https://www.faceit.com/en/championship/{source_id}"
    return None
