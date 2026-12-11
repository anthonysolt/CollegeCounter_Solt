import uuid
from django.core.validators import MinValueValidator
from django.db import models
from django.core.exceptions import ValidationError


class Team(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    picture = models.URLField(blank=True, null=True)
    school_name = models.CharField(max_length=100, blank=True, null=True)
    elo = models.IntegerField(default=1000, validators=[MinValueValidator(0)])
    captain = models.ForeignKey(
        "Player",
        on_delete=models.SET_NULL,
        related_name="captain_of",
        null=True,
        blank=True,
        help_text="Must be one of this team's roster",
    )

    def clean(self):
        # optional: raise a ValidationError before hitting the DB constraint
        if self.captain and self.captain.team_id != self.id:
            raise ValidationError({"captain": "Captain must be a member of this team."})

    def __str__(self):
        return self.name


class Player(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    picture = models.URLField(blank=True, null=True)
    skill_level = models.IntegerField(default=0, validators=[MinValueValidator(0)])
    steam_id = models.CharField(
        max_length=100, unique=True, blank=True, null=True, db_index=True
    )
    faceit_id = models.CharField(
        max_length=100, unique=True, blank=True, null=True, db_index=True
    )
    elo = models.IntegerField(default=1000, validators=[MinValueValidator(0)])
    team = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="roster", blank=True, null=True
    )
    benched = models.BooleanField(default=False)
    visible = models.BooleanField(default=True)
    seasons = models.ManyToManyField(
        "Season",
        related_name="players",
        blank=True,
        help_text="Seasons this player has participated in",
    )

    def __str__(self):
        return self.name


class Match(models.Model):
    """
    Model representing a match.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    regentsleague_id = models.IntegerField(
        unique=True, blank=True, null=True
    )
    team1 = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="matches_as_team1"
    )
    team2 = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="matches_as_team2"
    )
    date = models.DateTimeField()
    status = models.CharField(
        max_length=20,
        choices=[
            ("scheduled", "Scheduled"),
            ("in_progress", "In Progress"),
            ("completed", "Completed"),
            ("cancelled", "Cancelled"),
        ],
        default="scheduled",
    )
    season = models.ForeignKey(
        "Season",
        on_delete=models.CASCADE,
        related_name="matches",
        blank=True,
        null=True,
    )
    competition = models.ForeignKey(
        "Competition",
        on_delete=models.CASCADE,
        related_name="matches",
        blank=True,
        null=True,
    )
    url = models.URLField(blank=True, null=True, help_text="Link to match details")
    winner = models.ForeignKey(
        Team,
        on_delete=models.SET_NULL,
        related_name="matches_won",
        null=True,
        blank=True,
        help_text="Team that won the match, if applicable",
    )
    score_team1 = models.IntegerField(default=0)
    score_team2 = models.IntegerField(default=0)
    platform = models.CharField(
        max_length=20,
        default="other",
    )
    # Elo bookkeeping, written by views.elo.update_match_elos / revert_match_elos.
    # The *_elo_change values are what was added to each team's Elo, so a match
    # can be reverted exactly. Completed matches with a winner that existed
    # before tracking (migration 0013) have elo_applied=True with NULL
    # before/change values, and can't be reverted.
    elo_applied = models.BooleanField(
        default=False,
        help_text="Whether this match's result has been applied to team Elo",
    )
    team1_elo_before = models.IntegerField(null=True, blank=True)
    team2_elo_before = models.IntegerField(null=True, blank=True)
    team1_elo_change = models.IntegerField(null=True, blank=True)
    team2_elo_change = models.IntegerField(null=True, blank=True)

    # Background sync bookkeeping, written by views.match_sync. db_default keeps
    # inserts from code that predates these fields working.
    last_synced_at = models.DateTimeField(
        null=True, blank=True, help_text="Last refresh attempt, successful or not"
    )
    sync_failures = models.IntegerField(
        default=0, db_default=0, help_text="Failed refreshes in a row"
    )
    sync_disabled = models.BooleanField(
        default=False,
        db_default=False,
        help_text="Skipped by the background sync; needs an admin to review",
    )
    platform_status = models.CharField(
        max_length=40,
        null=True,
        blank=True,
        help_text="The platform's own status for the match, as last seen",
    )
    last_sync_error = models.TextField(
        null=True, blank=True, help_text="Why the last refresh failed, if it did"
    )

    class Meta:
        indexes = [models.Index(fields=["status", "date"])]

    def __str__(self):
        return (
            f"{self.team1} vs {self.team2} on {self.date.strftime('%Y-%m-%d %H:%M:%S')}"
        )


class Season(models.Model):
    """
    Model representing a season.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    start_date = models.DateTimeField()
    end_date = models.DateTimeField()

    def __str__(self):
        return self.name


class Participant(models.Model):
    """
    Model representing a participant in a competition.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name="participants",
        blank=True,
        null=True,
    )
    competition = models.ForeignKey(
        "Competition",
        on_delete=models.CASCADE,
        related_name="participants",
        blank=True,
        null=True,
    )
    faceit_id = models.CharField(
        max_length=100, unique=False, blank=True, null=True, db_index=True
    )
    playfly_id = models.CharField(
        max_length=100, unique=False, blank=True, null=True, db_index=True
    )
    playfly_participant_id = models.CharField(
        max_length=100, unique=False, blank=True, null=True, db_index=True
    )
    regentsleague_id = models.IntegerField(
        blank=True, unique=False, null=True, db_index=True
    )
    season = models.ForeignKey(
        Season,
        on_delete=models.CASCADE,
        related_name="participants",
        blank=True,
        null=True,
    )

    def __str__(self):
        return f"{self.team.name if self.team else 'No Team'} - {self.competition.name if self.competition else 'No Competition'}"


class Ranking(models.Model):
    """
    Model representing a ranking.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    date = models.DateTimeField(auto_now_add=True)
    season = models.ForeignKey(
        Season,
        on_delete=models.CASCADE,
        related_name="rankings",
        blank=True,
        null=True,
    )

    def __str__(self):
        return f"Ranking on {self.date.strftime('%Y-%m-%d %H:%M:%S')}"


class RankingItem(models.Model):
    """
    Model representing an item in a ranking.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ranking = models.ForeignKey(
        Ranking, on_delete=models.CASCADE, related_name="ranking_items"
    )
    team = models.ForeignKey(
        Team, on_delete=models.CASCADE, related_name="ranking_items"
    )
    rank = models.IntegerField(validators=[MinValueValidator(1)])
    elo = models.IntegerField(default=1000, validators=[MinValueValidator(0)])

    def __str__(self):
        return f"{self.team.name} - Rank {self.rank} - Elo {self.elo}"


class Event(models.Model):
    """
    Model representing an event.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    start_date = models.DateTimeField()
    end_date = models.DateTimeField()
    description = models.TextField(blank=True, null=True)
    winner = models.ForeignKey(
        Team,
        on_delete=models.SET_NULL,
        related_name="events_won",
        null=True,
        blank=True,
        help_text="Team that won the event, if applicable",
    )
    picture = models.URLField(blank=True, null=True, help_text="Event picture URL")
    season = models.ForeignKey(
        Season,
        on_delete=models.CASCADE,
        related_name="events",
        blank=True,
        null=True,
    )

    def __str__(self):
        return self.name


class EventMatch(models.Model):
    """
    Model representing a match in an event.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    match = models.ForeignKey(
        Match, on_delete=models.CASCADE, related_name="event_matches"
    )
    round = models.IntegerField(
        default=1,
        validators=[MinValueValidator(1)],
        help_text="Round number in the event",
    )
    num_in_bracket = models.IntegerField(
        default=1,
        validators=[MinValueValidator(1)],
        help_text="Match number in the bracket",
    )
    event = models.ForeignKey(
        Event, on_delete=models.CASCADE, related_name="event_matches"
    )
    is_bye = models.BooleanField(
        default=False, help_text="Indicates if this match is a bye round"
    )
    extra_info = models.JSONField(
        default=dict,
        blank=True,
        help_text="Additional information about the event match (round name, bracket position, etc.)",
    )

    def __str__(self):
        return f"EVENTMATCH: {self.match.team1} vs {self.match.team2} on {self.match.date.strftime('%Y-%m-%d %H:%M:%S')}"


class Competition(models.Model):
    """
    Model representing a competition.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)

    # Where the competition was last imported from, so it can be re-imported to
    # pick up new matches (e.g. later swiss/bracket rounds). Null for
    # competitions created by hand or imported before this was recorded.
    source_platform = models.CharField(max_length=20, blank=True, null=True)
    source_id = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Faceit championship, LeagueSpot season/stage or Regents League division",
    )
    source_id_type = models.CharField(
        max_length=10,
        blank=True,
        null=True,
        help_text='LeagueSpot only: whether source_id is a "season" or "stage"',
    )
    import_type = models.CharField(
        max_length=10, blank=True, null=True, help_text='"league" or "event"'
    )
    source_event = models.ForeignKey(
        "Event",
        on_delete=models.SET_NULL,
        related_name="+",
        blank=True,
        null=True,
        help_text="The event an event import adds its matches to",
    )
    url = models.URLField(
        blank=True,
        null=True,
        help_text="The league's page on its home platform (FACEIT, LeagueSpot, ...)",
    )
    playoff_spots = models.PositiveIntegerField(
        blank=True,
        null=True,
        validators=[MinValueValidator(1)],
        help_text="How many teams per group make playoffs; highlighted on League Standings",
    )

    def __str__(self):
        return self.name


class CustomEvent(models.Model):
    """
    Extended event model for custom events with additional features like bracket links, streams, etc.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.OneToOneField(
        Event,
        on_delete=models.CASCADE,
        related_name="custom_details",
        help_text="Base event this custom event extends",
    )
    bracket_link = models.URLField(
        blank=True,
        null=True,
        help_text="Link to tournament bracket (e.g., Challonge, Battlefy)",
    )
    stream_link = models.URLField(
        blank=True, null=True, help_text="Primary stream link (e.g., Twitch, YouTube)"
    )
    secondary_stream_link = models.URLField(
        blank=True, null=True, help_text="Secondary/backup stream link"
    )
    discord_link = models.URLField(
        blank=True, null=True, help_text="Discord server link for the event"
    )
    registration_link = models.URLField(
        blank=True, null=True, help_text="Registration/signup link"
    )
    rules_document = models.URLField(
        blank=True, null=True, help_text="Link to rules document or webpage"
    )
    prize_pool = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        blank=True,
        null=True,
        help_text="Total prize pool amount",
    )
    prize_currency = models.CharField(
        max_length=3,
        default="USD",
        help_text="Currency for prize pool (e.g., USD, EUR)",
    )
    max_teams = models.IntegerField(
        blank=True,
        null=True,
        validators=[MinValueValidator(1)],
        help_text="Maximum number of teams allowed",
    )
    entry_fee = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        blank=True,
        null=True,
        help_text="Entry fee per team",
    )
    format = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text="Tournament format (e.g., Single Elimination, Double Elimination, Swiss)",
    )
    game_mode = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        help_text="Game mode or ruleset (e.g., 5v5, Best of 3)",
    )
    division = models.CharField(
        max_length=20,
        choices=[
            ("honors", "Honors"),
            ("open", "Open"),
        ],
        blank=True,
        null=True,
        help_text="Division type for the event (Honors or Open)",
    )
    is_featured = models.BooleanField(
        default=False, help_text="Mark this event as featured on the website"
    )
    is_public = models.BooleanField(
        default=True, help_text="Whether this event is visible to public"
    )
    is_trophycase = models.BooleanField(
        default=False, help_text="Whether this event shows on a team trophy case"
    )
    registration_open = models.BooleanField(
        default=False, help_text="Whether registration is currently open"
    )
    registration_deadline = models.DateTimeField(
        blank=True, null=True, help_text="Deadline for team registration"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Social media links
    twitter_hashtag = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Official hashtag for the event (without #)",
    )

    # Additional metadata as JSON field for flexibility
    metadata = models.JSONField(
        default=dict, blank=True, help_text="Additional custom data as JSON"
    )

    def __str__(self):
        return f"Custom: {self.event.name}"

    class Meta:
        verbose_name = "Custom Event"
        verbose_name_plural = "Custom Events"


class Group(models.Model):
    """
    A group (division) of teams within a competition's season, shown on the
    League Standings page. A team's record is taken from every completed match
    it played in the competition that season, not just games inside the group.
    """

    TIEBREAKER_CHOICES = [
        ("overall_record", "Overall Record"),
        ("necc", "NECC Tiebreaker"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    competition = models.ForeignKey(
        Competition, on_delete=models.CASCADE, related_name="groups"
    )
    season = models.ForeignKey(Season, on_delete=models.CASCADE, related_name="groups")
    teams = models.ManyToManyField(Team, related_name="league_groups", blank=True)
    tiebreaker = models.CharField(
        max_length=20,
        choices=TIEBREAKER_CHOICES,
        default="overall_record",
        help_text="How teams with the same record are ordered",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        unique_together = ("competition", "season", "name")

    def __str__(self):
        return f"{self.competition.name} {self.season.name} - {self.name}"


class PlayoffBracket(models.Model):
    """
    A competition season's single-elimination playoff bracket, shown on the
    League Standings page. Its rounds and slot counts follow from team_count
    (see cc.playoffs); only the filled slots are stored.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    competition = models.ForeignKey(
        Competition, on_delete=models.CASCADE, related_name="playoff_brackets"
    )
    season = models.ForeignKey(
        Season, on_delete=models.CASCADE, related_name="playoff_brackets"
    )
    team_count = models.PositiveIntegerField(
        validators=[MinValueValidator(2)], help_text="Teams in the bracket, 2-64"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("competition", "season")

    def __str__(self):
        return f"{self.competition.name} {self.season.name} playoffs"


class PlayoffSlot(models.Model):
    """
    One match spot in a playoff bracket: an existing match, or a bye (a team
    that advances without playing). A slot with neither isn't stored.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    bracket = models.ForeignKey(
        PlayoffBracket, on_delete=models.CASCADE, related_name="slots"
    )
    round = models.PositiveIntegerField(help_text="1 is the first round")
    position = models.PositiveIntegerField(help_text="1 is the top of the round")
    match = models.ForeignKey(
        Match,
        on_delete=models.SET_NULL,
        related_name="playoff_slots",
        null=True,
        blank=True,
    )
    bye_team = models.ForeignKey(
        Team,
        on_delete=models.SET_NULL,
        related_name="playoff_byes",
        null=True,
        blank=True,
        help_text="Team that advances without a match (first round only)",
    )

    class Meta:
        ordering = ["round", "position"]
        unique_together = ("bracket", "round", "position")

    def __str__(self):
        return f"{self.bracket} R{self.round} #{self.position}"



class StandingsPageCompetition(models.Model):
    """
    A competition shown on one of the site's league standings pages
    (/leagues/<league>/standings). The leagues themselves are defined by the
    frontend; this only records which competitions each page lists, in order.
    Competitions are named rather than linked, since same-named competitions
    count as one league (see public_league_standings).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    league = models.SlugField(max_length=50, help_text='The page\'s league, e.g. "pcl"')
    competition_name = models.CharField(max_length=100)
    order = models.PositiveIntegerField(default=0, help_text="0 is shown first")

    class Meta:
        ordering = ["league", "order"]
        unique_together = ("league", "competition_name")

    def __str__(self):
        return f"{self.league}: {self.competition_name}"
