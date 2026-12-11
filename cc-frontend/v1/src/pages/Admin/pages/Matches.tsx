import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  Copy,
  ExternalLink,
  Filter,
  Plus,
  Search,
  Swords,
  Trash2,
  TrendingUp,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Logo from "@/components/Logo";
import {
  applyMatchElo,
  createEventMatch,
  createMatch,
  deleteMatch,
  revertMatchElo,
  updateEventMatch,
  updateMatch,
  type Match,
} from "@/services/api";
import {
  Chips,
  Empty,
  Field,
  ListPanel,
  ListRow,
  Loading,
  LoadError,
  MasterDetail,
  PageHeader,
  Panel,
  Pill,
  SaveBar,
  Segmented,
  ShowMore,
  StatusBadge,
} from "../components/ui";
import {
  CompetitionSelect,
  EventSelect,
  SeasonSelect,
  TeamSelect,
} from "../components/selects";
import {
  useAdminCompetitions,
  useAdminEvents,
  useAdminMatches,
  useAdminSeasons,
  useAdminTeams,
  useRefresh,
} from "../lib/queries";
import { useDraft } from "../lib/persist";
import { useUrlFilters } from "../lib/url";
import { useConfirm, useToast } from "../lib/feedback";
import {
  apiError,
  formatDateTime,
  fromLocalInput,
  MATCH_PLATFORMS,
  MATCH_STATUSES,
  platformLabel,
  toLocalInput,
  type MatchPlatform,
  type MatchStatus,
} from "../lib/format";
import { needsElo } from "../lib/elo";

const PAGE = 100;

const FILTER_DEFAULTS = {
  q: "",
  status: "all",
  kind: "all", // all | event | league
  competition: "all",
  season: "all",
  event: "all",
  from: "",
  to: "",
  elo: "all", // all | missing
  team: "", // a team id: only its matches
  sort: "newest",
};

export default function MatchesPage() {
  const { matchId } = useParams();
  const { data: matches, isLoading, error, refetch } = useAdminMatches();
  const { filters, search } = useUrlFilters(FILTER_DEFAULTS);

  const selected =
    matchId && matchId !== "new"
      ? matches?.find((m) => m.id === matchId)
      : undefined;

  let detail: React.ReactNode;
  if (matchId === "new") {
    detail = <MatchEditor key="new" match={null} />;
  } else if (!matchId) {
    detail = (
      <Panel>
        <Empty icon={<Swords />} title="Pick a match to edit">
          Or{" "}
          <Link to="/admin/matches/new" className="text-primary underline">
            create a new one
          </Link>
          .
        </Empty>
      </Panel>
    );
  } else if (isLoading) {
    detail = <Loading label="Loading match..." />;
  } else if (!selected) {
    detail = (
      <Panel>
        <Empty title="Match not found">
          It may have been deleted.{" "}
          <Link to={`/admin/matches${search}`} className="text-primary underline">
            Back to matches
          </Link>
        </Empty>
      </Panel>
    );
  } else {
    detail = <MatchEditor key={selected.id} match={selected} />;
  }

  return (
    <>
      <PageHeader
        title="Matches"
        actions={
          <Button asChild>
            <Link to={`/admin/matches/new${filters.event !== "all" ? `?event=${filters.event}` : ""}`}>
              <Plus /> New match
            </Link>
          </Button>
        }
      />
      {error ? (
        <LoadError
          message={apiError(error, "Couldn't load matches.")}
          onRetry={refetch}
        />
      ) : (
        <MasterDetail
          showDetail={!!matchId}
          backTo={`/admin/matches${search}`}
          list={<MatchList matches={matches} loading={isLoading} />}
          detail={detail}
        />
      )}
    </>
  );
}

function MatchList({
  matches,
  loading,
}: {
  matches?: Match[];
  loading: boolean;
}) {
  const { matchId } = useParams();
  const { filters, setFilter, clearFilters, activeCount, search } =
    useUrlFilters(FILTER_DEFAULTS);
  const [showFilters, setShowFilters] = useState(activeCount > 0);
  const [limit, setLimit] = useState(PAGE);
  const { data: competitions = [] } = useAdminCompetitions();
  const { data: seasons = [] } = useAdminSeasons();
  const { data: events = [] } = useAdminEvents();

  const filtered = useMemo(() => {
    const query = filters.q.trim().toLowerCase();
    const from = filters.from ? new Date(filters.from) : null;
    const to = filters.to ? new Date(`${filters.to}T23:59:59.999`) : null;
    const result = (matches ?? []).filter((m) => {
      if (
        query &&
        ![
          m.team1.name,
          m.team2.name,
          m.competition?.name,
          m.event_match?.event.name,
          m.id,
        ].some((text) => text?.toLowerCase().includes(query))
      )
        return false;
      if (filters.status !== "all" && m.status !== filters.status) return false;
      if (filters.kind === "event" && !m.event_match) return false;
      if (filters.kind === "league" && m.event_match) return false;
      if (
        filters.competition !== "all" &&
        m.competition?.id !== filters.competition
      )
        return false;
      if (filters.season !== "all" && m.season?.id !== filters.season)
        return false;
      if (filters.event !== "all" && m.event_match?.event.id !== filters.event)
        return false;
      if (filters.elo === "missing" && !needsElo(m)) return false;
      if (
        filters.team &&
        m.team1.id !== filters.team &&
        m.team2.id !== filters.team
      )
        return false;
      const date = new Date(m.date);
      if (from && date < from) return false;
      if (to && date > to) return false;
      return true;
    });
    return filters.sort === "oldest" ? result.reverse() : result;
  }, [matches, filters]);

  // Start from the top when the filters change
  const filterKey = JSON.stringify(filters);
  const [shownFor, setShownFor] = useState(filterKey);
  if (shownFor !== filterKey) {
    setShownFor(filterKey);
    setLimit(PAGE);
  }

  return (
    <ListPanel
      header={
        <>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
              <Input
                value={filters.q}
                onChange={(e) => setFilter("q", e.target.value)}
                placeholder="Search teams, competitions..."
                className="pl-8"
              />
            </div>
            <Button
              variant={showFilters ? "secondary" : "outline"}
              size="icon"
              onClick={() => setShowFilters((s) => !s)}
              title="Filters"
              className="relative"
            >
              <Filter />
              {activeCount > 0 && (
                <span className="bg-primary text-primary-foreground absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full text-[10px]">
                  {activeCount}
                </span>
              )}
            </Button>
          </div>
          {filters.team && (
            <Pill className="text-foreground">
              Team:{" "}
              {(matches ?? []).find((m) => m.team1.id === filters.team)?.team1
                .name ??
                (matches ?? []).find((m) => m.team2.id === filters.team)?.team2
                  .name ??
                "unknown"}
              <button
                type="button"
                className="hover:text-foreground cursor-pointer"
                onClick={() => setFilter("team", "")}
                aria-label="Clear team filter"
              >
                <X className="size-3" />
              </button>
            </Pill>
          )}
          <Chips
            value={filters.status}
            onChange={(v) => setFilter("status", v)}
            options={[
              { value: "all", label: "All" },
              ...MATCH_STATUSES.map((s) => ({ value: s.value, label: s.label })),
            ]}
          />
          {showFilters && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <FilterSelect
                label="Competition"
                value={filters.competition}
                onChange={(v) => setFilter("competition", v)}
                options={competitions.map((c) => ({ value: c.id, label: c.name }))}
              />
              <FilterSelect
                label="Season"
                value={filters.season}
                onChange={(v) => setFilter("season", v)}
                options={seasons.map((s) => ({ value: s.id, label: s.name }))}
              />
              <FilterSelect
                label="Event"
                value={filters.event}
                onChange={(v) => setFilter("event", v)}
                options={events.map((e) => ({ value: e.id, label: e.name }))}
              />
              <FilterSelect
                label="Type"
                value={filters.kind}
                onChange={(v) => setFilter("kind", v)}
                options={[
                  { value: "event", label: "Event matches" },
                  { value: "league", label: "League matches" },
                ]}
              />
              <Field label="From">
                <Input
                  type="date"
                  value={filters.from}
                  onChange={(e) => setFilter("from", e.target.value)}
                  className="h-8 text-xs"
                />
              </Field>
              <Field label="To">
                <Input
                  type="date"
                  value={filters.to}
                  onChange={(e) => setFilter("to", e.target.value)}
                  className="h-8 text-xs"
                />
              </Field>
              <FilterSelect
                label="Sort"
                value={filters.sort}
                onChange={(v) => setFilter("sort", v)}
                allLabel="Newest first"
                allValue="newest"
                options={[{ value: "oldest", label: "Oldest first" }]}
              />
              <label className="flex items-end gap-2 pb-1.5 text-xs">
                <Switch
                  checked={filters.elo === "missing"}
                  onCheckedChange={(on) => setFilter("elo", on ? "missing" : "all")}
                />
                Elo not applied
              </label>
              {activeCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="col-span-2"
                  onClick={clearFilters}
                >
                  <X /> Clear filters
                </Button>
              )}
            </div>
          )}
        </>
      }
      footer={
        matches &&
        `${filtered.length} of ${matches.length} matches`
      }
    >
      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <Empty title="No matches">Try other filters.</Empty>
      ) : (
        <>
          {filtered.slice(0, limit).map((m) => (
            <ListRow
              key={m.id}
              to={`/admin/matches/${m.id}${search}`}
              active={m.id === matchId}
            >
              <MatchRowContent match={m} />
            </ListRow>
          ))}
          <ShowMore
            shown={limit}
            total={filtered.length}
            onMore={() => setLimit((l) => l + PAGE)}
          />
        </>
      )}
    </ListPanel>
  );
}

export function MatchRowContent({ match: m }: { match: Match }) {
  const done = m.status === "completed";
  const won = (teamId: string) => done && m.winner?.id === teamId;
  const showScore = m.status !== "scheduled";
  return (
    <div className="min-w-0">
      {[m.team1, m.team2].map((team, i) => (
        <div key={i} className="flex items-center gap-2 leading-5">
          <Logo src={team.picture} type="team" className="size-4 shrink-0" />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              won(team.id) && "font-semibold",
              done && !won(team.id) && "text-muted-foreground",
            )}
          >
            {team.name}
          </span>
          {showScore && (
            <span
              className={cn(
                "font-mono text-sm",
                won(team.id) && "text-green-500",
              )}
            >
              {i === 0 ? m.score_team1 : m.score_team2}
            </span>
          )}
        </div>
      ))}
      <div className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-xs">
        <StatusBadge status={m.status} variant="dot" />
        <span className="shrink-0">· {formatDateTime(m.date)}</span>
        {(m.event_match || m.competition) && (
          <span className="truncate">
            ·{" "}
            {m.event_match
              ? `${m.event_match.event.name} R${m.event_match.round}`
              : m.competition?.name}
          </span>
        )}
        {needsElo(m) && (
          <span className="ml-auto shrink-0 text-amber-400">No Elo</span>
        )}
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
  allValue = "all",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  allLabel?: string;
  allValue?: string;
}) {
  return (
    <Field label={label}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-8 w-full text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={allValue}>{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Editor

interface MatchForm {
  team1_id: string;
  team2_id: string;
  date: string; // datetime-local
  status: MatchStatus;
  url: string;
  score_team1: number;
  score_team2: number;
  platform: MatchPlatform;
  season_id: string;
  competition_id: string;
  winner_id: string;
  in_event: boolean;
  event_id: string;
  round: number;
  num_in_bracket: number;
  is_bye: boolean;
  round_name: string;
  bracket_position: string;
  notes: string;
  external_match_ids: string[];
}

const EMPTY_FORM: MatchForm = {
  team1_id: "",
  team2_id: "",
  date: "",
  status: "scheduled",
  url: "",
  score_team1: 0,
  score_team2: 0,
  platform: "other",
  season_id: "",
  competition_id: "",
  winner_id: "",
  in_event: false,
  event_id: "",
  round: 1,
  num_in_bracket: 1,
  is_bye: false,
  round_name: "",
  bracket_position: "",
  notes: "",
  external_match_ids: [],
};

function formFromMatch(m: Match): MatchForm {
  const em = m.event_match;
  return {
    team1_id: m.team1.id,
    team2_id: m.team2.id,
    date: toLocalInput(m.date),
    status: m.status as MatchStatus,
    url: m.url ?? "",
    score_team1: m.score_team1,
    score_team2: m.score_team2,
    platform: m.platform as MatchPlatform,
    season_id: m.season?.id ?? "",
    competition_id: m.competition?.id ?? "",
    winner_id: m.winner?.id ?? "",
    in_event: !!em,
    event_id: em?.event.id ?? "",
    round: em?.round ?? 1,
    num_in_bracket: em?.num_in_bracket ?? 1,
    is_bye: em?.is_bye ?? false,
    round_name: em?.extra_info?.round_name ?? "",
    bracket_position: em?.extra_info?.bracket_position ?? "",
    notes: em?.extra_info?.notes ?? "",
    external_match_ids: em?.extra_info?.external_match_ids ?? [],
  };
}

// The winner the scores say, if they say one
function winnerFromScore(form: MatchForm) {
  if (form.score_team1 > form.score_team2) return form.team1_id;
  if (form.score_team2 > form.score_team1) return form.team2_id;
  return "";
}

function MatchEditor({ match }: { match: Match | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { search } = useUrlFilters(FILTER_DEFAULTS);
  const { data: matches = [] } = useAdminMatches();
  const { data: teams = [] } = useAdminTeams();
  const refresh = useRefresh();
  const toast = useToast();
  const confirm = useConfirm();

  // A new match can start as a copy of another (?from=) or in an event (?event=)
  const fromId = params.get("from");
  const eventParam = params.get("event");
  const base = useMemo((): MatchForm => {
    if (match) return formFromMatch(match);
    const source = fromId ? matches.find((m) => m.id === fromId) : undefined;
    if (source) {
      return {
        ...formFromMatch(source),
        status: "scheduled",
        score_team1: 0,
        score_team2: 0,
        winner_id: "",
        url: "",
        num_in_bracket: (source.event_match?.num_in_bracket ?? 0) + 1,
        external_match_ids: [],
      };
    }
    if (eventParam) return { ...EMPTY_FORM, in_event: true, event_id: eventParam };
    return EMPTY_FORM;
  }, [match, matches, fromId, eventParam]);

  const draftKey = match
    ? `match:${match.id}`
    : `match:new:${fromId ?? ""}:${eventParam ?? ""}`;
  const { value: form, setValue, field, dirty, discard } = useDraft(
    draftKey,
    base,
  );
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<"elo" | "delete" | null>(null);
  const [newExternalId, setNewExternalId] = useState("");

  const teamName = (id: string) =>
    teams.find((t) => t.id === id)?.name ??
    (match && id === match.team1.id
      ? match.team1.name
      : match && id === match.team2.id
        ? match.team2.name
        : "");

  // Keep the winner one of the two teams
  const setTeam = (key: "team1_id" | "team2_id", id: string) =>
    setValue((prev) => {
      const next = { ...prev, [key]: id };
      if (next.winner_id && ![next.team1_id, next.team2_id].includes(next.winner_id))
        next.winner_id = "";
      return next;
    });

  const swapTeams = () =>
    setValue((prev) => ({
      ...prev,
      team1_id: prev.team2_id,
      team2_id: prev.team1_id,
      score_team1: prev.score_team2,
      score_team2: prev.score_team1,
    }));

  const scoreWinner = winnerFromScore(form);
  const problems: string[] = [];
  if (!form.team1_id || !form.team2_id) problems.push("Pick both teams.");
  if (form.team1_id && form.team1_id === form.team2_id)
    problems.push("A team can't play itself.");
  if (!match && !form.date) problems.push("Set the date.");
  if (form.in_event && !form.event_id) problems.push("Pick the event.");
  if (form.in_event && (form.round < 1 || form.num_in_bracket < 1))
    problems.push("Round and bracket position start at 1.");

  const extraInfo = () => ({
    // Keep keys the editor doesn't show (an import may have set them)
    ...(match?.event_match?.extra_info ?? {}),
    round_name: form.round_name,
    bracket_position: form.bracket_position,
    notes: form.notes,
    external_match_ids: form.external_match_ids,
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problems.length) {
      toast.error("Can't save yet", problems.join(" "));
      return;
    }
    setSaving(true);
    const common = {
      team1_id: form.team1_id,
      team2_id: form.team2_id,
      status: form.status,
      score_team1: form.score_team1,
      score_team2: form.score_team2,
      platform: form.platform,
    };
    const eventFields = {
      event_id: form.event_id,
      round: form.round,
      num_in_bracket: form.num_in_bracket,
      is_bye: form.is_bye,
      extra_info: extraInfo(),
    };
    try {
      if (match) {
        const update = {
          ...common,
          // A cleared date would become "now"; leave it as it was instead
          ...(form.date && { date: fromLocalInput(form.date) ?? undefined }),
          // Empty clears these (the update API takes null as "none")
          url: (form.url || null) as string | undefined,
          season_id: (form.season_id || null) as string | undefined,
          competition_id: (form.competition_id || null) as string | undefined,
          winner_id: form.winner_id || null,
        };
        const result = match.event_match
          ? await updateEventMatch(match.id, { ...update, ...eventFields })
          : await updateMatch(match.id, update);
        await refresh("matches", "teams");
        discard();
        toast.success("Match saved", eloSummary(result.elo, match));
        if (result.elo_warning) toast.info("Elo not reverted", result.elo_warning);
      } else {
        const create = {
          ...common,
          date: fromLocalInput(form.date) ?? undefined,
          url: form.url || undefined,
          season_id: form.season_id || undefined,
          competition_id: form.competition_id || undefined,
          winner_id: form.winner_id || undefined,
        };
        const result = form.in_event
          ? await createEventMatch({ ...create, ...eventFields })
          : await createMatch(create);
        await refresh("matches", "teams");
        discard();
        toast.success(
          "Match created",
          `${result.team1.name} vs ${result.team2.name}`,
        );
        navigate(`/admin/matches/${result.id}${search}`);
      }
    } catch (err) {
      toast.error(
        match ? "Couldn't save the match" : "Couldn't create the match",
        apiError(err, "Try again."),
      );
    } finally {
      setSaving(false);
    }
  };

  const applyElo = async () => {
    if (!match) return;
    setBusy("elo");
    try {
      const r = await applyMatchElo(match.id);
      await refresh("matches", "teams");
      toast.success(
        "Elo applied",
        `${r.team1.name} ${r.team1.old_elo} → ${r.team1.new_elo}, ${r.team2.name} ${r.team2.old_elo} → ${r.team2.new_elo}`,
      );
    } catch (err) {
      toast.error("Couldn't apply Elo", apiError(err, "Try again."));
    } finally {
      setBusy(null);
    }
  };

  const revertElo = async () => {
    if (!match) return;
    const ok = await confirm({
      title: "Revert this match's Elo?",
      description:
        "Both teams get back the Elo this match gave or took. Later matches aren't recalculated; run a full recalculation from Tools if exact history matters.",
      confirmLabel: "Revert Elo",
    });
    if (!ok) return;
    setBusy("elo");
    try {
      const r = await revertMatchElo(match.id);
      await refresh("matches", "teams");
      toast.success(
        "Elo reverted",
        `${r.team1.name} now ${r.team1.new_elo}, ${r.team2.name} now ${r.team2.new_elo}`,
      );
    } catch (err) {
      toast.error("Couldn't revert Elo", apiError(err, "Try again."));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!match) return;
    const ok = await confirm({
      title: "Delete this match?",
      description: `${match.team1.name} vs ${match.team2.name}, ${formatDateTime(match.date)}. Any Elo it applied is reverted. This can't be undone.`,
      confirmLabel: "Delete match",
      destructive: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      await deleteMatch(match.id);
      discard();
      await refresh("matches", "teams");
      toast.success("Match deleted");
      navigate(`/admin/matches${search}`);
    } catch (err) {
      toast.error("Couldn't delete the match", apiError(err, "Try again."));
      setBusy(null);
    }
  };

  const addExternalId = () => {
    const id = newExternalId.trim();
    if (!id) return;
    field("external_match_ids")([...form.external_match_ids, id]);
    setNewExternalId("");
  };

  return (
    <form onSubmit={save} className="bg-card rounded-xl border-2 p-4 pb-0">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-muted-foreground text-xs tracking-wide uppercase">
            {match ? (match.event_match ? "Event match" : "Match") : "New match"}
          </div>
          <h2 className="truncate text-2xl">
            {form.team1_id || form.team2_id
              ? `${teamName(form.team1_id) || "TBD"} vs ${teamName(form.team2_id) || "TBD"}`
              : "Untitled match"}
          </h2>
        </div>
        {match && (
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to={`/matches/${match.id}`} target="_blank">
                <ExternalLink /> Public page
              </Link>
            </Button>
            {match.url && (
              <Button type="button" variant="outline" size="sm" asChild>
                <a
                  href={match.url.replace("{lang}", "en")}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink /> {platformLabel(match.platform)}
                </a>
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to={`/admin/matches/new?from=${match.id}`}>
                <Copy /> Duplicate
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={remove}
              disabled={busy !== null}
              className="text-red-400 hover:text-red-300"
            >
              {busy === "delete" ? <Spinner /> : <Trash2 />} Delete
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-5">
        {/* Teams & score */}
        <div className="grid items-end gap-3 @md:grid-cols-[1fr_auto_1fr]">
          <Field label="Team 1">
            <TeamSelect
              value={form.team1_id}
              onChange={(id) => setTeam("team1_id", id)}
              exclude={[form.team2_id]}
            />
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={swapTeams}
            title="Swap teams and scores"
          >
            ⇄
          </Button>
          <Field label="Team 2">
            <TeamSelect
              value={form.team2_id}
              onChange={(id) => setTeam("team2_id", id)}
              exclude={[form.team1_id]}
            />
          </Field>
        </div>

        <Field label="Status">
          <Segmented
            size="sm"
            value={form.status}
            onChange={field("status")}
            options={MATCH_STATUSES}
          />
        </Field>

        <div className="grid gap-3 @md:grid-cols-3">
          <Field label={`${teamName(form.team1_id) || "Team 1"} score`}>
            <Input
              type="number"
              min={0}
              value={form.score_team1}
              onChange={(e) => field("score_team1")(Number(e.target.value) || 0)}
              className="font-mono"
            />
          </Field>
          <Field label={`${teamName(form.team2_id) || "Team 2"} score`}>
            <Input
              type="number"
              min={0}
              value={form.score_team2}
              onChange={(e) => field("score_team2")(Number(e.target.value) || 0)}
              className="font-mono"
            />
          </Field>
          <Field
            label="Winner"
            hint={
              scoreWinner && scoreWinner !== form.winner_id ? (
                <button
                  type="button"
                  className="text-primary cursor-pointer underline"
                  onClick={() => field("winner_id")(scoreWinner)}
                >
                  Set to {teamName(scoreWinner)} (from score)
                </button>
              ) : form.status === "completed" && !form.winner_id ? (
                <span className="text-amber-400">
                  No winner: Elo won't be applied
                </span>
              ) : undefined
            }
          >
            <Select
              value={form.winner_id || "none"}
              onValueChange={(v) => field("winner_id")(v === "none" ? "" : v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No winner</SelectItem>
                {form.team1_id && (
                  <SelectItem value={form.team1_id}>
                    {teamName(form.team1_id) || "Team 1"}
                  </SelectItem>
                )}
                {form.team2_id && form.team2_id !== form.team1_id && (
                  <SelectItem value={form.team2_id}>
                    {teamName(form.team2_id) || "Team 2"}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid gap-3 @md:grid-cols-2">
          <Field label="Date & time (your time zone)">
            <Input
              type="datetime-local"
              value={form.date}
              onChange={(e) => field("date")(e.target.value)}
            />
          </Field>
          <Field label="Platform">
            <Select
              value={form.platform}
              onValueChange={(v) => field("platform")(v as MatchPlatform)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MATCH_PLATFORMS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <Field label="Match URL">
          <Input
            type="url"
            value={form.url}
            onChange={(e) => field("url")(e.target.value)}
            placeholder="https://www.faceit.com/..."
          />
        </Field>

        <div className="grid gap-3 @md:grid-cols-2">
          <Field label="Competition">
            <CompetitionSelect
              value={form.competition_id}
              onChange={field("competition_id")}
            />
          </Field>
          <Field label="Season">
            <SeasonSelect value={form.season_id} onChange={field("season_id")} />
          </Field>
        </div>

        {/* Event */}
        <div className="rounded-xl border-2 p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold">Part of an event bracket</div>
              {match && (
                <p className="text-muted-foreground text-xs">
                  {match.event_match
                    ? "An event match stays in an event; move it to another one below."
                    : "A league match can't be moved into an event. Duplicate it into one and delete this one instead."}
                </p>
              )}
            </div>
            <Switch
              checked={form.in_event}
              onCheckedChange={field("in_event")}
              disabled={!!match}
            />
          </div>
          {form.in_event && (
            <div className="mt-3 space-y-3">
              <Field label="Event">
                <EventSelect value={form.event_id} onChange={field("event_id")} />
              </Field>
              <div className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
                <Field label="Round">
                  <Input
                    type="number"
                    min={1}
                    value={form.round}
                    onChange={(e) => field("round")(Number(e.target.value) || 0)}
                  />
                </Field>
                <Field label="Position in round">
                  <Input
                    type="number"
                    min={1}
                    value={form.num_in_bracket}
                    onChange={(e) =>
                      field("num_in_bracket")(Number(e.target.value) || 0)
                    }
                  />
                </Field>
                <Field label="Round name" className="col-span-2">
                  <Input
                    value={form.round_name}
                    onChange={(e) => field("round_name")(e.target.value)}
                    placeholder="e.g. Quarterfinals"
                  />
                </Field>
              </div>
              <div className="grid gap-3 @md:grid-cols-2">
                <Field label="Bracket">
                  <Input
                    value={form.bracket_position}
                    onChange={(e) => field("bracket_position")(e.target.value)}
                    placeholder="e.g. Upper bracket"
                  />
                </Field>
                <label className="flex items-end gap-2 pb-2 text-sm">
                  <Switch checked={form.is_bye} onCheckedChange={field("is_bye")} />
                  Bye (one team advances without playing)
                </label>
              </div>
              <Field label="Notes">
                <Textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => field("notes")(e.target.value)}
                />
              </Field>
              <Field
                label="Series game IDs"
                hint="The platform's match IDs for each game of a Bo3/Bo5 series."
              >
                <div className="flex gap-2">
                  <Input
                    value={newExternalId}
                    onChange={(e) => setNewExternalId(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addExternalId();
                      }
                    }}
                    placeholder="Paste an ID and press Enter"
                  />
                  <Button type="button" variant="outline" onClick={addExternalId}>
                    <Plus />
                  </Button>
                </div>
                {form.external_match_ids.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {form.external_match_ids.map((id, i) => (
                      <Pill key={`${id}-${i}`} className="font-mono">
                        {id}
                        <button
                          type="button"
                          className="hover:text-foreground cursor-pointer"
                          onClick={() =>
                            field("external_match_ids")(
                              form.external_match_ids.filter((_, j) => j !== i),
                            )
                          }
                          aria-label={`Remove ${id}`}
                        >
                          <X className="size-3" />
                        </button>
                      </Pill>
                    ))}
                  </div>
                )}
              </Field>
            </div>
          )}
        </div>

        {match && (
          <EloPanel
            match={match}
            busy={busy === "elo"}
            onApply={applyElo}
            onRevert={revertElo}
          />
        )}
      </div>

      {problems.length > 0 && dirty && (
        <p className="mt-4 text-sm text-amber-400">{problems.join(" ")}</p>
      )}
      <SaveBar
        dirty={dirty}
        creating={!match}
        saving={saving}
        onDiscard={discard}
        saveLabel={match ? "Save match" : "Create match"}
        canSave={problems.length === 0}
      />
    </form>
  );
}

function eloSummary(elo: Match["elo"], match: Match) {
  if (!elo?.applied || elo.team1_change == null || elo.team2_change == null)
    return undefined;
  const fmt = (n: number) => (n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`);
  return `Elo: ${match.team1.name} ${fmt(elo.team1_change)}, ${match.team2.name} ${fmt(elo.team2_change)}`;
}

function EloPanel({
  match,
  busy,
  onApply,
  onRevert,
}: {
  match: Match;
  busy: boolean;
  onApply: () => void;
  onRevert: () => void;
}) {
  const elo = match.elo;
  const tracked =
    elo?.applied && elo.team1_change != null && elo.team2_change != null;
  const change = (n: number | null) =>
    n == null ? "" : n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`;

  return (
    <div className="rounded-xl border-2 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <TrendingUp className="size-4" /> Elo
        </div>
        <div className="flex gap-1.5">
          {needsElo(match) && (
            <Button type="button" size="sm" onClick={onApply} disabled={busy}>
              {busy ? <Spinner /> : <TrendingUp />} Apply Elo
            </Button>
          )}
          {elo?.applied && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRevert}
              disabled={busy || !tracked}
              title={
                tracked
                  ? undefined
                  : "Applied before changes were tracked; run a full recalculation instead"
              }
            >
              {busy ? <Spinner /> : <Undo2 />} Revert Elo
            </Button>
          )}
        </div>
      </div>
      {elo?.applied ? (
        tracked ? (
          <div className="grid grid-cols-2 gap-2 text-sm">
            {(
              [
                [match.team1, elo.team1_before, elo.team1_change],
                [match.team2, elo.team2_before, elo.team2_change],
              ] as const
            ).map(([team, before, delta]) => (
              <div key={team.id} className="bg-muted rounded-lg px-3 py-2">
                <div className="truncate">{team.name}</div>
                <div className="font-mono">
                  {before != null && `${Math.round(before)} `}
                  <span
                    className={
                      (delta ?? 0) >= 0 ? "text-green-500" : "text-red-500"
                    }
                  >
                    {change(delta)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            Applied before changes were tracked, so the amounts aren't known.
          </p>
        )
      ) : (
        <p className="text-muted-foreground text-sm">
          {needsElo(match)
            ? "Not applied yet. Saving applies it automatically when the match is completed with a winner; apply it now if it was missed."
            : "Not applied. Elo applies when the match is saved as completed with a winner."}
        </p>
      )}
    </div>
  );
}
