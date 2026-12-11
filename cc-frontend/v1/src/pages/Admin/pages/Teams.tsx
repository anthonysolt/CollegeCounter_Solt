import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  ArrowRight,
  Combine,
  Download,
  ExternalLink,
  Search,
  Shield,
  Swords,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import Logo from "@/components/Logo";
import { mergeTeams, type Team } from "@/services/api";
import {
  importTeamFromFaceit,
  pictureUploadError,
  updateTeam,
  uploadTeamPicture,
  type ImportTeamFromFaceitResponse,
} from "@/services/api-team-player-edit";
import {
  Chips,
  Empty,
  Field,
  ListPanel,
  ListRow,
  LoadError,
  Loading,
  MasterDetail,
  PageHeader,
  Panel,
  Pill,
  SaveBar,
  ShowMore,
} from "../components/ui";
import { PictureInput } from "../components/PictureInput";
import { TeamSelect } from "../components/selects";
import {
  useAdminMatches,
  useAdminPlayers,
  useAdminTeams,
  useRefresh,
} from "../lib/queries";
import { useDraft } from "../lib/persist";
import { useUrlFilters } from "../lib/url";
import { useConfirm, useToast } from "../lib/feedback";
import { apiError, plural } from "../lib/format";

const PAGE = 150;
const FILTER_DEFAULTS = { q: "", sort: "elo" };

export default function TeamsPage() {
  const { teamId } = useParams();
  const { data: teams, isLoading, error, refetch } = useAdminTeams();
  const { search } = useUrlFilters(FILTER_DEFAULTS);

  let detail: React.ReactNode;
  if (teamId === "import") {
    detail = <ImportFromFaceit />;
  } else if (teamId === "merge") {
    detail = <MergeTeams />;
  } else if (!teamId) {
    detail = (
      <Panel>
        <Empty icon={<Shield />} title="Pick a team to edit">
          Teams are created by imports, or{" "}
          <Link to="/admin/teams/import" className="text-primary underline">
            from a Faceit team
          </Link>
          .
        </Empty>
      </Panel>
    );
  } else if (isLoading) {
    detail = <Loading label="Loading team..." />;
  } else {
    const team = teams?.find((t) => t.id === teamId);
    detail = team ? (
      <TeamEditor key={team.id} team={team} />
    ) : (
      <Panel>
        <Empty title="Team not found">It may have been merged away.</Empty>
      </Panel>
    );
  }

  return (
    <>
      <PageHeader
        title="Teams"
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to={`/admin/teams/merge${search}`}>
                <Combine /> Merge teams
              </Link>
            </Button>
            <Button asChild>
              <Link to={`/admin/teams/import${search}`}>
                <Download /> Import from Faceit
              </Link>
            </Button>
          </>
        }
      />
      {error ? (
        <LoadError
          message={apiError(error, "Couldn't load teams.")}
          onRetry={refetch}
        />
      ) : (
        <MasterDetail
          showDetail={!!teamId}
          backTo={`/admin/teams${search}`}
          list={<TeamList teams={teams} loading={isLoading} />}
          detail={detail}
        />
      )}
    </>
  );
}

function TeamList({ teams, loading }: { teams?: Team[]; loading: boolean }) {
  const { teamId } = useParams();
  const { filters, setFilter, search } = useUrlFilters(FILTER_DEFAULTS);
  const { data: players = [] } = useAdminPlayers();
  const [limit, setLimit] = useState(PAGE);

  const rosterSize = useMemo(() => {
    const counts = new Map<string, number>();
    players.forEach((p) => {
      if (p.team) counts.set(p.team.id, (counts.get(p.team.id) ?? 0) + 1);
    });
    return counts;
  }, [players]);

  const filtered = useMemo(() => {
    const query = filters.q.trim().toLowerCase();
    return (teams ?? [])
      .filter(
        (t) =>
          !query ||
          t.name.toLowerCase().includes(query) ||
          t.school_name?.toLowerCase().includes(query) ||
          t.id === query,
      )
      .sort((a, b) =>
        filters.sort === "name" ? a.name.localeCompare(b.name) : b.elo - a.elo,
      );
  }, [teams, filters.q, filters.sort]);

  return (
    <ListPanel
      header={
        <>
          <div className="relative">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
            <Input
              value={filters.q}
              onChange={(e) => {
                setFilter("q", e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Search name or school..."
              className="pl-8"
            />
          </div>
          <Chips
            value={filters.sort}
            onChange={(v) => setFilter("sort", v)}
            options={[
              { value: "elo", label: "By Elo" },
              { value: "name", label: "By name" },
            ]}
          />
        </>
      }
      footer={teams && `${filtered.length} of ${teams.length} teams`}
    >
      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <Empty title="No teams match" />
      ) : (
        <>
          {filtered.slice(0, limit).map((team) => (
            <ListRow
              key={team.id}
              to={`/admin/teams/${team.id}${search}`}
              active={team.id === teamId}
            >
              <div className="flex items-center gap-3">
                <Logo src={team.picture} type="team" className="size-8 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{team.name}</div>
                  <div className="text-muted-foreground truncate text-xs">
                    {team.school_name || "No school"} ·{" "}
                    {plural(rosterSize.get(team.id) ?? 0, "player")}
                  </div>
                </div>
                <span className="bg-secondary rounded-md px-1.5 py-0.5 font-mono text-xs">
                  {Math.round(team.elo)}
                </span>
              </div>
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

interface TeamForm {
  name: string;
  school_name: string;
  elo: number;
}

function TeamEditor({ team }: { team: Team }) {
  const { data: players = [] } = useAdminPlayers();
  const { data: matches = [] } = useAdminMatches();
  const refresh = useRefresh();
  const toast = useToast();
  const confirm = useConfirm();

  const saved: TeamForm = {
    name: team.name,
    school_name: team.school_name ?? "",
    elo: Math.round(team.elo),
  };
  const { value: form, field, dirty, discard } = useDraft(
    `team:${team.id}`,
    saved,
  );
  const [picture, setPicture] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const roster = players
    .filter((p) => p.team?.id === team.id)
    .sort((a, b) => Number(a.benched) - Number(b.benched) || b.elo - a.elo);
  const matchCount = matches.filter(
    (m) => m.team1.id === team.id || m.team2.id === team.id,
  ).length;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.elo !== saved.elo) {
      const ok = await confirm({
        title: "Change this team's Elo by hand?",
        description: `${saved.elo} → ${form.elo}. A later full Elo recalculation will overwrite it.`,
        confirmLabel: "Save anyway",
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      if (dirty) await updateTeam(team.id, form);
      // After the other fields, so a picture the backend refuses doesn't
      // lose them
      if (picture) {
        try {
          await uploadTeamPicture(team.id, picture);
          setPicture(null);
        } catch (err) {
          toast.error("Saved, but the picture wasn't", pictureUploadError(err));
        }
      }
      await refresh("teams", "players", "matches");
      discard();
      toast.success(`Saved ${form.name}`);
    } catch (err) {
      toast.error("Couldn't save the team", apiError(err, "Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="bg-card rounded-xl border-2 p-4 pb-0">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-muted-foreground text-xs tracking-wide uppercase">
            Team
          </div>
          <h2 className="text-2xl">{team.name}</h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="outline" size="sm" asChild>
            <Link to={`/teams/${team.id}`} target="_blank">
              <ExternalLink /> Public page
            </Link>
          </Button>
          <Button type="button" variant="outline" size="sm" asChild>
            <Link to={`/admin/matches?team=${team.id}`}>
              <Swords /> {plural(matchCount, "match", "matches")}
            </Link>
          </Button>
          <Button type="button" variant="outline" size="sm" asChild>
            <Link to={`/admin/teams/merge?remove=${team.id}`}>
              <Combine /> Merge into another team
            </Link>
          </Button>
        </div>
      </div>

      <div className="space-y-5">
        <PictureInput
          type="team"
          current={team.picture}
          pending={picture}
          onPick={setPicture}
          onClear={() => setPicture(null)}
        />
        <div className="grid gap-3 @md:grid-cols-2">
          <Field label="Team name" htmlFor="team-name">
            <Input
              id="team-name"
              required
              value={form.name}
              onChange={(e) => field("name")(e.target.value)}
            />
          </Field>
          <Field label="School" htmlFor="team-school">
            <Input
              id="team-school"
              value={form.school_name}
              onChange={(e) => field("school_name")(e.target.value)}
            />
          </Field>
        </div>
        <Field
          label="Elo"
          htmlFor="team-elo"
          className="max-w-48"
        >
          <Input
            id="team-elo"
            type="number"
            value={form.elo}
            onChange={(e) => field("elo")(Number(e.target.value) || 0)}
            className="font-mono"
          />
        </Field>

        <div>
          <div className="mb-2 flex items-center gap-2 font-semibold">
            <Users className="size-4" /> Roster ({roster.length})
          </div>
          {roster.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No players on this team.
            </p>
          ) : (
            <div className="grid gap-1.5 @xl:grid-cols-2">
              {roster.map((p) => {
                const flags = [p.benched && "Benched", !p.visible && "Hidden"]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <Link
                    key={p.id}
                    to={`/admin/players/${p.id}`}
                    className="hover:bg-muted flex items-center gap-2 rounded-lg border px-2 py-1"
                  >
                    <Logo
                      src={p.picture}
                      type="player"
                      className={cn("size-7", flags && "opacity-50")}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block truncate text-sm",
                          flags && "text-muted-foreground",
                        )}
                      >
                        {p.name}
                      </span>
                      {flags && (
                        <span className="text-muted-foreground block text-[11px] leading-tight">
                          {flags}
                        </span>
                      )}
                    </span>
                    <span className="text-muted-foreground font-mono text-xs">
                      {p.elo}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <SaveBar
        dirty={dirty || !!picture}
        saving={saving}
        onDiscard={() => {
          discard();
          setPicture(null);
        }}
        saveLabel="Save team"
        canSave={!!form.name.trim()}
      />
    </form>
  );
}

function ImportFromFaceit() {
  const [url, setUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportTeamFromFaceitResponse | null>(
    null,
  );
  const refresh = useRefresh();
  const toast = useToast();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setImporting(true);
    setResult(null);
    try {
      const response = await importTeamFromFaceit({ team_url: url.trim() });
      await refresh("teams", "players");
      setResult(response);
      setUrl("");
      toast.success(`Imported ${response.team.name}`);
    } catch (err) {
      toast.error("Import failed", apiError(err, "Check the URL."));
    } finally {
      setImporting(false);
    }
  };

  return (
    <Panel
      title="Import a team from Faceit"
    >
      <form onSubmit={submit} className="flex flex-col gap-2 @md:flex-row">
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.faceit.com/en/teams/..."
          disabled={importing}
        />
        <Button type="submit" disabled={importing || !url.trim()}>
          {importing ? <Spinner /> : <Download />} Import
        </Button>
      </form>
      {result && (
        <div className="mt-4 space-y-3 rounded-xl border-2 p-3">
          <Link
            to={`/admin/teams/${result.team.id}`}
            className="hover:bg-muted flex items-center gap-3 rounded-lg p-1"
          >
            <Logo src={result.team.picture} type="team" className="size-10" />
            <div className="flex-1">
              <div className="font-semibold">{result.team.name}</div>
              <div className="text-muted-foreground text-sm">
                {result.team.elo} Elo
              </div>
            </div>
            <ArrowRight className="size-4" />
          </Link>
          <div className="flex flex-wrap gap-1.5">
            {result.players.map((p) => (
              <Pill key={p.id}>
                {p.name}
                {p.existed && " (existing)"}
              </Pill>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

function MergeTeams() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: teams = [] } = useAdminTeams();
  const { data: players = [] } = useAdminPlayers();
  const refresh = useRefresh();
  const toast = useToast();
  const confirm = useConfirm();
  const [merging, setMerging] = useState(false);
  const [keepOtherElo, setKeepOtherElo] = useState(false);

  // In the URL, so links from a team page can prefill it
  const keepId = params.get("keep") ?? "";
  const removeId = params.get("remove") ?? "";
  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const keep = teams.find((t) => t.id === keepId);
  const remove = teams.find((t) => t.id === removeId);
  const rosterOf = (id: string) => players.filter((p) => p.team?.id === id);

  const merge = async () => {
    if (!keep || !remove) return;
    const ok = await confirm({
      title: `Merge ${remove.name} into ${keep.name}?`,
      description: `${remove.name}'s players, matches and competition entries move to ${keep.name}, then ${remove.name} is deleted. This can't be undone.`,
      confirmLabel: "Merge teams",
      destructive: true,
      requireText: "merge teams",
    });
    if (!ok) return;
    setMerging(true);
    try {
      const result = await mergeTeams({
        primary_team_id: keep.id,
        secondary_team_id: remove.id,
        keep_secondary_elo: keepOtherElo,
      });
      await refresh("teams", "players", "matches", "competitions");
      toast.success(
        result.message,
        `${result.merged_data.players_moved} players moved, ${result.merged_data.matches_updated} matches and ${result.merged_data.participants_merged} competition entries updated.`,
      );
      navigate(`/admin/teams/${keep.id}`);
    } catch (err) {
      toast.error("Merge failed", apiError(err, "Try again."));
    } finally {
      setMerging(false);
    }
  };

  const side = (team: Team | undefined, role: "keep" | "remove") => (
    <div
      className={`rounded-xl border-2 p-3 ${
        team
          ? role === "keep"
            ? "border-green-500/50"
            : "border-red-500/40"
          : "border-dashed"
      }`}
    >
      <div className="text-muted-foreground mb-2 text-xs tracking-wide uppercase">
        {role === "keep" ? "Keep" : "Merge away (deleted)"}
      </div>
      <TeamSelect
        value={role === "keep" ? keepId : removeId}
        onChange={(id) => setParam(role, id)}
        exclude={[role === "keep" ? removeId : keepId]}
        allowNone
      />
      {team && (
        <div className="mt-3 flex items-center gap-3">
          <Logo src={team.picture} type="team" className="size-10" />
          <div className="min-w-0 text-sm">
            <div className="truncate font-semibold">{team.name}</div>
            <div className="text-muted-foreground">
              {team.school_name || "No school"} ·{" "}
              {plural(rosterOf(team.id).length, "player")} ·{" "}
              {Math.round(team.elo)} Elo
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <Panel
      title="Merge teams"
      description="One team keeps everything; the other is deleted."
    >
      <div className="grid items-center gap-3 @2xl:grid-cols-[1fr_auto_1fr]">
        {side(remove, "remove")}
        <ArrowRight className="text-muted-foreground mx-auto hidden @2xl:block" />
        {side(keep, "keep")}
      </div>

      <label className="mt-4 flex items-center gap-2 text-sm">
        <Switch checked={keepOtherElo} onCheckedChange={setKeepOtherElo} />
        Use the merged-away team's Elo
        {keep && remove && (
          <span className="text-muted-foreground">
            ({Math.round(keepOtherElo ? remove.elo : keep.elo)} Elo after)
          </span>
        )}
      </label>

      <div className="mt-4 flex justify-end">
        <Button
          variant="destructive"
          disabled={!keep || !remove || merging}
          onClick={merge}
        >
          {merging ? <Spinner /> : <Combine />} Merge teams
        </Button>
      </div>
    </Panel>
  );
}
