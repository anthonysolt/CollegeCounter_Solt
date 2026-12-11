import { useEffect, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Search } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  fetchAllTeams,
  resolveImportTeams,
  type ResolvedImportTeam,
  type Team,
} from "@/services/api";
import { cn } from "@/lib/utils";
import { Loading, LoadError } from "./ui";
import {
  AUTO_SELECT_MIN_OVERLAP,
  blocksImport,
  findMergeGroups,
  isLinkable,
  suggestionReason,
  targetTeamId,
  type ImportPlatform,
  type MatcherChoices,
  type RawPayload,
} from "../lib/importSources";
import { apiError, plural } from "../lib/format";

// Checks the preview's teams against the database with a dry run of the
// import's own team lookup, so only teams it wouldn't link need attention.
export function ParticipantMatcher({
  previewData,
  platform,
  seasonId,
  choices,
  setChoices,
  confirmedMerges,
  setConfirmedMerges,
  onReadyChange,
}: {
  previewData: RawPayload;
  platform: ImportPlatform;
  seasonId: string;
  // Owned by the parent so they survive a reload
  choices: MatcherChoices;
  setChoices: Dispatch<SetStateAction<MatcherChoices>>;
  confirmedMerges: string[];
  setConfirmedMerges: Dispatch<SetStateAction<string[]>>;
  // Whether the import can safely run with the current choices
  onReadyChange: (ready: boolean) => void;
}) {
  // What was loaded, and for which preview and attempt, so loading is
  // derived rather than set at the start of the effect
  const [loaded, setLoaded] = useState<{
    for: RawPayload;
    season: string;
    attempt: number;
    resolvedTeams: ResolvedImportTeam[];
    allTeams: Team[];
    error: string;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showMatched, setShowMatched] = useState(false);
  const loading =
    !loaded ||
    loaded.for !== previewData ||
    loaded.season !== seasonId ||
    loaded.attempt !== attempt;
  const resolvedTeams = loading ? [] : loaded.resolvedTeams;
  const allTeams = loading ? [] : loaded.allTeams;
  const error = loading ? "" : loaded.error;

  useEffect(() => {
    if (!previewData) return;
    // Ignore a response that arrives after the inputs changed
    let cancelled = false;
    Promise.all([
      resolveImportTeams({ platform, season_id: seasonId, data: previewData }),
      fetchAllTeams(),
    ])
      .then(([resolved, teams]) => {
        if (cancelled) return;
        // Pre-select suggestions backed by the roster, keeping earlier picks.
        // Never pre-select a team another platform team already imports as:
        // merges are only made by an explicit pick and confirmation.
        setChoices((prev) => {
          const next = { ...prev };
          const used = new Set(
            resolved.teams
              .map((team) => targetTeamId(team, next))
              .filter(Boolean),
          );
          resolved.teams.forEach((team) => {
            const top = team.suggestions[0];
            if (
              !team.match &&
              isLinkable(team) &&
              !(team.key in next) &&
              top?.roster_overlap >= AUTO_SELECT_MIN_OVERLAP &&
              !used.has(top.team.id)
            ) {
              next[team.key] = top.team.id;
              used.add(top.team.id);
            }
          });
          return next;
        });
        setLoaded({
          for: previewData,
          season: seasonId,
          attempt,
          resolvedTeams: resolved.teams,
          allTeams: teams,
          error: "",
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setLoaded({
          for: previewData,
          season: seasonId,
          attempt,
          resolvedTeams: [],
          allTeams: [],
          error: apiError(err, "Failed to check teams"),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [previewData, platform, seasonId, setChoices, attempt]);

  const unmatched = resolvedTeams.filter((team) => !team.match);
  const matched = resolvedTeams.filter((team) => team.match);
  const blocking = unmatched.filter((team) => blocksImport(team, choices));
  const mergeGroups = findMergeGroups(resolvedTeams, choices, allTeams);
  const unconfirmed = mergeGroups.filter(
    (group) => !confirmedMerges.includes(group.id),
  );
  // Distinct new teams: same-name new teams import as one
  const newTeamCount = new Set(
    unmatched
      .filter((team) => !team.ambiguous && !targetTeamId(team, choices))
      .map((team) => team.name),
  ).size;

  // Importing without a successful check would create every unmatched team
  // as a duplicate, an ambiguous team without a pick fails the import, and
  // merges must be confirmed
  const ready =
    !loading && !error && blocking.length === 0 && unconfirmed.length === 0;
  useEffect(() => {
    onReadyChange(ready);
  }, [ready, onReadyChange]);

  // Existing team id -> the other platform teams importing as it
  const usedByOthers = (key: string) => {
    const used: Record<string, string[]> = {};
    resolvedTeams.forEach((team) => {
      const teamId = targetTeamId(team, choices);
      if (team.key !== key && teamId) (used[teamId] ??= []).push(team.name);
    });
    return used;
  };

  if (loading) return <Loading label="Checking teams against the database..." />;
  if (error)
    return (
      <LoadError
        message={`${error}. Importing is off until the teams are checked.`}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        <Stat tone="good">
          {matched.length} of {resolvedTeams.length} teams already linked
        </Stat>
        {unmatched.length > 0 && (
          <Stat>{plural(newTeamCount, "new team")} will be created</Stat>
        )}
        {blocking.length > 0 && (
          <Stat tone="bad">{blocking.length} must be resolved</Stat>
        )}
        {unconfirmed.length > 0 && (
          <Stat tone="warn">{unconfirmed.length} merge(s) to confirm</Stat>
        )}
      </div>

      {mergeGroups.length > 0 && (
        <div className="rounded-xl border-2 border-amber-500/50 p-3">
          <div className="mb-1 flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4 text-amber-400" /> Confirm merges
          </div>
          <p className="text-muted-foreground mb-2 text-sm">
            These platform teams would import as one team, combining their
            matches and Elo. Confirm each, or change the picks below.
          </p>
          {mergeGroups.map((group) => (
            <label
              key={group.id}
              className="flex cursor-pointer items-start gap-2 border-t py-2 text-sm"
            >
              <Checkbox
                className="mt-0.5"
                checked={confirmedMerges.includes(group.id)}
                onCheckedChange={(checked) =>
                  setConfirmedMerges((prev) =>
                    checked === true
                      ? [...prev, group.id]
                      : prev.filter((id) => id !== group.id),
                  )
                }
              />
              <span>
                Merge{" "}
                <strong>{group.teams.map((t) => t.name).join(" and ")}</strong>{" "}
                into {group.label}
              </span>
            </label>
          ))}
        </div>
      )}

      {unmatched.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border-2 border-green-500/40 p-3">
          <CheckCircle2 className="size-5 text-green-500" />
          Every team links to an existing team.
        </div>
      ) : (
        <div className="grid gap-3 @2xl:grid-cols-2">
          {unmatched.map((team) => (
            <UnmatchedTeamCard
              key={team.key}
              team={team}
              allTeams={allTeams}
              choice={choices[team.key]}
              usedBy={usedByOthers(team.key)}
              onChoose={(teamId) =>
                setChoices((prev) => ({ ...prev, [team.key]: teamId }))
              }
            />
          ))}
        </div>
      )}

      {matched.length > 0 && (
        <div className="rounded-xl border-2">
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between p-3 text-left font-semibold"
            onClick={() => setShowMatched((s) => !s)}
          >
            {plural(matched.length, "linked team")}
            <ChevronDown
              className={cn("size-4 transition-transform", showMatched && "rotate-180")}
            />
          </button>
          {showMatched && (
            <div className="border-t-2">
              {matched.map((team) => (
                <div
                  key={team.key}
                  className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-sm last:border-b-0"
                >
                  <span className="truncate">{team.name}</span>
                  <span className="text-muted-foreground truncate text-right">
                    → {team.match!.team.name} ({team.match!.team.elo}) ·{" "}
                    {team.match!.method === "platform_id" ? "platform ID" : "name"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: "good" | "bad" | "warn";
}) {
  return (
    <span
      className={cn(
        "rounded-full border px-2.5 py-0.5",
        tone === "good" && "border-green-500/40 text-green-400",
        tone === "bad" && "border-red-500/50 text-red-400",
        tone === "warn" && "border-amber-500/50 text-amber-400",
      )}
    >
      {children}
    </span>
  );
}

function UnmatchedTeamCard({
  team,
  allTeams,
  choice,
  usedBy,
  onChoose,
}: {
  team: ResolvedImportTeam;
  allTeams: Team[];
  choice: string | null | undefined;
  // Existing team id -> names of the other platform teams importing as it
  usedBy: Record<string, string[]>;
  onChoose: (teamId: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const results = query
    ? allTeams.filter((t) => t.name.toLowerCase().includes(query)).slice(0, 6)
    : [];
  const chosenFromSearch =
    choice && !team.suggestions.some((s) => s.team.id === choice)
      ? allTeams.find((t) => t.id === choice)
      : undefined;
  const blocked = blocksImport(team, choice ? { [team.key]: choice } : {});

  const option = (
    id: string,
    title: string,
    detail: ReactNode,
    elo: number | null,
    onSelect?: () => void,
  ) => {
    const others = id ? usedBy[id] : undefined;
    const selected = id ? choice === id : !choice;
    return (
      <button
        type="button"
        key={id || "new"}
        onClick={() => {
          onChoose(id || null);
          onSelect?.();
        }}
        className={cn(
          "flex w-full cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors",
          selected ? "border-primary bg-primary/10" : "hover:bg-muted/50",
        )}
      >
        <span
          className={cn(
            "mt-1 size-3 shrink-0 rounded-full border-2",
            selected ? "border-primary bg-primary" : "border-muted-foreground",
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{title}</span>
          {detail && (
            <span className="text-muted-foreground block text-xs">{detail}</span>
          )}
          {others && (
            <span className="block text-xs text-amber-400">
              {others.join(", ")} also import as this team; picking it merges
              them.
            </span>
          )}
        </span>
        {elo !== null && (
          <span className="text-muted-foreground font-mono text-xs">{elo}</span>
        )}
      </button>
    );
  };

  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border-2 p-3",
        blocked && "border-red-500/50",
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="truncate font-semibold">{team.name}</h3>
        <span className="text-muted-foreground shrink-0 text-xs">
          {plural(team.roster_size, "player")}
        </span>
      </div>

      {!isLinkable(team) ? (
        <p
          className={cn(
            "text-sm",
            team.ambiguous ? "text-red-400" : "text-muted-foreground",
          )}
        >
          {team.ambiguous
            ? `The platform gives no ID for this team and several teams are named "${team.name}", so the import will fail. Merge the duplicates first (Teams → Merge teams).`
            : "The platform gives no ID for this team, so it can't be linked before importing. A new team is created; merge it afterwards if it's a duplicate."}
        </p>
      ) : (
        <>
          {team.ambiguous && (
            <p className="text-sm text-red-400">
              Several teams are named "{team.name}". Pick the right one.
            </p>
          )}
          <div className="space-y-1.5">
            {team.suggestions.map((s) =>
              option(
                s.team.id,
                s.team.name,
                suggestionReason(s, team.roster_size),
                s.team.elo,
              ),
            )}
            {chosenFromSearch &&
              option(
                chosenFromSearch.id,
                chosenFromSearch.name,
                chosenFromSearch.school_name,
                chosenFromSearch.elo,
              )}
            {!team.ambiguous &&
              option("", "Create a new team", "No existing team is this one", null)}
          </div>
          <div className="relative">
            <Search className="text-muted-foreground absolute top-2 left-2.5 size-4" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search all teams..."
              className="h-8 pl-8 text-sm"
            />
          </div>
          {results.length > 0 && (
            <div className="space-y-1.5">
              {results.map((t) =>
                option(t.id, t.name, t.school_name, t.elo, () => setSearch("")),
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
