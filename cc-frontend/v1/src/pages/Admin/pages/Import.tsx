import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CloudDownload,
  Plus,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import SearchSelect from "@/components/SearchSelect";
import {
  importMatches,
  updateMatches,
  type ImportMatchesResponse,
  type UpdateMatchesResponse,
} from "@/services/api";
import { cn } from "@/lib/utils";
import { Field, PageHeader, Panel, Segmented } from "../components/ui";
import { EventSelect, SeasonSelect } from "../components/selects";
import { ParticipantMatcher } from "../components/ParticipantMatcher";
import { NewEventButton, NewSeasonButton } from "../components/dialogs";
import {
  useAdminCompetitions,
  useAdminEvents,
  useAdminSeasons,
  useRefresh,
} from "../lib/queries";
import { clearPersisted, usePersistentState } from "../lib/persist";
import { useToast } from "../lib/feedback";
import {
  fetchImportData,
  leagueSpotSourceIdType,
  participantMatchesFromChoices,
  type ImportPlatform,
  type ImportType,
  type LeagueSpotIdType,
  type MatcherChoices,
  type RawPayload,
} from "../lib/importSources";
import {
  apiError,
  formatDate,
  platformLabel,
  plural,
  statusLabel,
} from "../lib/format";

const KEY = "import:";

interface Setup {
  mode: "new" | "existing";
  competitionId: string; // existing
  competitionName: string; // new
  platform: ImportPlatform | "";
  importType: ImportType;
  sourceId: string;
  leagueSpotIdType: LeagueSpotIdType;
  seasonId: string;
  eventId: string;
}

const EMPTY_SETUP: Setup = {
  mode: "new",
  competitionId: "",
  competitionName: "",
  platform: "",
  importType: "league",
  sourceId: "",
  leagueSpotIdType: "season",
  seasonId: "",
  eventId: "",
};

interface Outcome {
  imported: ImportMatchesResponse;
  refreshed: UpdateMatchesResponse | null;
  refreshError?: string;
}

type StepId =
  | "start"
  | "platform"
  | "format"
  | "season"
  | "event"
  | "source"
  | "preview"
  | "teams"
  | "done";

const STEP_LABELS: Record<StepId, string> = {
  start: "Start",
  platform: "Platform",
  format: "Format",
  season: "Season",
  event: "Event",
  source: "Source",
  preview: "Preview",
  teams: "Teams",
  done: "Done",
};

// A new competition is set up a question at a time. Updating one reuses its
// saved source, so those questions share one screen.
function stepsFor(setup: Setup): StepId[] {
  if (setup.mode === "existing")
    return ["start", "source", "preview", "teams", "done"];
  return [
    "start",
    "platform",
    "format",
    "season",
    ...(setup.importType === "event" ? (["event"] as const) : []),
    "source",
    "preview",
    "teams",
    "done",
  ];
}

// What a preview was fetched with, so a changed setup can't import stale data
const sourceSignature = (s: Setup) =>
  JSON.stringify([
    s.platform,
    s.sourceId.trim(),
    leagueSpotSourceIdType(s.importType, s.leagueSpotIdType),
  ]);

export default function ImportPage() {
  const [setup, setSetup] = usePersistentState<Setup>(`${KEY}setup`, EMPTY_SETUP);
  const [step, setStep] = usePersistentState<StepId>(`${KEY}step`, "start");
  const [preview, setPreview] = usePersistentState<{
    signature: string;
    data: RawPayload;
  } | null>(`${KEY}preview`, null);
  const [choices, setChoices] = usePersistentState<MatcherChoices>(
    `${KEY}choices`,
    {},
  );
  const [confirmedMerges, setConfirmedMerges] = usePersistentState<string[]>(
    `${KEY}merges`,
    [],
  );
  const [outcome, setOutcome] = usePersistentState<Outcome | null>(
    `${KEY}outcome`,
    null,
  );
  const [busy, setBusy] = useState<"" | "fetching" | "importing">("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const onReadyChange = useCallback((r: boolean) => setReady(r), []);

  const { data: competitions = [] } = useAdminCompetitions();
  const refresh = useRefresh();
  const toast = useToast();

  const set = <K extends keyof Setup>(key: K, value: Setup[K]) =>
    setSetup((prev) => ({ ...prev, [key]: value }));

  const competition = competitions.find((c) => c.id === setup.competitionId);
  const idType = leagueSpotSourceIdType(setup.importType, setup.leagueSpotIdType);
  const steps = stepsFor(setup);
  // A step saved before the mode or format changed may no longer exist
  const current: StepId = steps.includes(step) ? step : "start";
  const index = steps.indexOf(current);
  const stale = !preview || preview.signature !== sourceSignature(setup);

  // Picking an existing competition fills in where it was imported from
  const pickCompetition = useCallback(
    (id: string) => {
      const picked = competitions.find((c) => c.id === id);
      const source = picked?.source;
      setSetup((prev) => ({
        ...prev,
        mode: "existing",
        competitionId: id,
        seasonId: picked?.seasons.length === 1 ? picked.seasons[0].id : "",
        // No saved source: make the admin pick the platform rather than guess
        platform: source?.platform ?? "",
        sourceId: source?.id ?? "",
        leagueSpotIdType: source?.id_type ?? "season",
        importType: source?.import_type ?? "league",
        eventId: source?.event_id ?? "",
      }));
    },
    [competitions, setSetup],
  );

  // /admin/import?competition=<id> starts an update of that competition
  const [params, setParams] = useSearchParams();
  const linked = params.get("competition");
  useEffect(() => {
    if (!linked || competitions.length === 0) return;
    pickCompetition(linked);
    setPreview(null);
    setOutcome(null);
    setStep("start");
    setParams({}, { replace: true });
  }, [
    linked,
    competitions.length,
    pickCompetition,
    setPreview,
    setOutcome,
    setStep,
    setParams,
  ]);

  // What's missing before a step can be left
  const problem = (id: StepId): string => {
    switch (id) {
      case "start":
        if (setup.mode === "existing") {
          if (!setup.competitionId) return "Pick the competition to update.";
          if (!setup.seasonId) return "Pick the season.";
        }
        return "";
      case "platform":
        return setup.platform ? "" : "Pick the platform.";
      case "season":
        return setup.seasonId ? "" : "Pick the season.";
      case "event":
        return setup.eventId ? "" : "Pick or create the event.";
      case "source":
        if (!setup.platform) return "Pick the platform.";
        if (setup.mode === "new" && !setup.competitionName.trim())
          return "Name the competition.";
        if (!setup.sourceId.trim())
          return setup.platform === "regentsleague"
            ? "Pick the division."
            : "Enter the platform ID.";
        if (setup.importType === "event" && !setup.eventId)
          return "Pick the event.";
        return "";
      case "preview":
        return stale ? "Fetch the matches first." : "";
      case "teams":
        if (stale) return "Fetch the matches first.";
        return ready ? "" : "Resolve the teams above.";
      default:
        return "";
    }
  };

  const goTo = (id: StepId) => {
    setError("");
    setStep(id);
    window.scrollTo({ top: 0 });
  };

  const fetchPreview = async () => {
    if (!setup.platform) return false;
    setBusy("fetching");
    setError("");
    try {
      const data = await fetchImportData(
        setup.platform,
        setup.sourceId.trim(),
        idType,
      );
      setPreview({ signature: sourceSignature(setup), data });
      // Picks belong to the previous preview's teams
      setChoices({});
      setConfirmedMerges([]);
      setReady(false);
      return true;
    } catch (err) {
      setError(
        apiError(err, "Couldn't fetch matches. Check the platform and ID."),
      );
      return false;
    } finally {
      setBusy("");
    }
  };

  const runImport = async () => {
    if (!preview || stale || !setup.platform) return;
    setBusy("importing");
    setError("");
    try {
      const imported = await importMatches({
        platform: setup.platform,
        competition_name:
          setup.mode === "existing"
            ? (competition?.name ?? "")
            : setup.competitionName.trim(),
        competition_id:
          setup.mode === "existing" ? setup.competitionId : undefined,
        season_id: setup.seasonId,
        data: preview.data,
        participant_matches: participantMatchesFromChoices(
          choices,
          setup.platform,
        ),
        event_id: setup.importType === "event" ? setup.eventId : undefined,
        import_type: setup.importType,
        source_id: setup.sourceId.trim(),
        source_id_type: idType,
      });
      // The import skips matches it already has, so when updating a
      // competition, refresh those separately
      let refreshed: UpdateMatchesResponse | null = null;
      let refreshError: string | undefined;
      if (setup.mode === "existing") {
        try {
          refreshed = await updateMatches({
            competition_id: setup.competitionId,
          });
        } catch (err) {
          refreshError = apiError(err, "Refreshing existing matches failed.");
        }
      }
      // The preview is large and done with
      setPreview(null);
      setOutcome({ imported, refreshed, refreshError });
      goTo("done");
      await refresh("matches", "teams", "players", "competitions", "events");
      toast.success("Import complete");
    } catch (err) {
      setError(apiError(err, "Import failed. Please try again."));
    } finally {
      setBusy("");
    }
  };

  const next = async () => {
    if (problem(current)) return;
    if (current === "teams") return runImport();
    // Leaving the source fetches its matches, unless they're already here
    if (current === "source" && stale && !(await fetchPreview())) return;
    goTo(steps[index + 1]);
  };

  const back = () => index > 0 && goTo(steps[index - 1]);

  // Clear what an import made, keeping the setup
  const resetRun = () => {
    setPreview(null);
    setChoices({});
    setConfirmedMerges([]);
    setOutcome(null);
    setError("");
  };

  const startOver = () => {
    clearPersisted(KEY);
    setSetup(EMPTY_SETUP);
    resetRun();
    goTo("start");
  };

  const touched =
    current !== "start" ||
    JSON.stringify(setup) !== JSON.stringify(EMPTY_SETUP);
  const blocker = problem(current);

  return (
    <>
      <PageHeader
        title="Import"
        actions={
          touched && (
            <Button variant="outline" size="sm" onClick={startOver}>
              <RotateCcw /> Start over
            </Button>
          )
        }
      />

      <Stepper
        steps={steps}
        current={index}
        onPick={(i) => current !== "done" && goTo(steps[i])}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
        className={cn("mx-auto", current === "teams" ? "max-w-5xl" : "max-w-3xl")}
      >
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border-2 border-red-500/50 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-400" />
            {error}
          </div>
        )}

        {current === "start" && (
          <StartStep setup={setup} set={set} pickCompetition={pickCompetition} />
        )}
        {current === "platform" && (
          <StepCard
            title="Platform"
          >
            <ChoiceCards
              value={setup.platform}
              onChange={(v) =>
                setSetup((prev) => ({ ...prev, platform: v, sourceId: "" }))
              }
              options={[
                {
                  value: "faceit",
                  label: "Faceit",
                },
                {
                  value: "leaguespot",
                  label: "LeagueSpot",
                },
                {
                  value: "regentsleague",
                  label: "Regents League",
                },
              ]}
            />
          </StepCard>
        )}
        {current === "format" && (
          <StepCard
            title="Format"
          >
            <FormatFields setup={setup} set={set} />
          </StepCard>
        )}
        {current === "season" && (
          <StepCard
            title="Season"
          >
            <SeasonStep
              value={setup.seasonId}
              onChange={(v) => set("seasonId", v)}
            />
          </StepCard>
        )}
        {current === "event" && (
          <StepCard
            title="Event"
          >
            <EventStep
              seasonId={setup.seasonId}
              value={setup.eventId}
              onChange={(v) => set("eventId", v)}
            />
          </StepCard>
        )}
        {current === "source" && (
          <StepCard
            title="Source"
            help={
              setup.mode === "existing" && !competition?.source
                ? "No saved source yet; it's remembered after this import."
                : undefined
            }
          >
            <SourceStep setup={setup} set={set} />
          </StepCard>
        )}
        {(current === "preview" || current === "teams") && stale && (
          <Panel
            tone="warning"
            title="Refetch matches"
            description={
              preview
                ? "The source changed."
                : "Too large to keep through a reload."
            }
          >
            <Button
              type="button"
              onClick={fetchPreview}
              disabled={busy !== "" || !!problem("source")}
            >
              {busy === "fetching" ? <Spinner /> : <RefreshCw />} Fetch
              matches
            </Button>
          </Panel>
        )}
        {current === "preview" && !stale && (
          <PreviewStep data={preview!.data} />
        )}
        {current === "teams" && !stale && (
          <StepCard
            title="Teams"
          >
            <ParticipantMatcher
              previewData={preview!.data}
              platform={setup.platform as ImportPlatform}
              seasonId={setup.seasonId}
              choices={choices}
              setChoices={setChoices}
              confirmedMerges={confirmedMerges}
              setConfirmedMerges={setConfirmedMerges}
              onReadyChange={onReadyChange}
            />
          </StepCard>
        )}
        {current === "done" &&
          (outcome ? (
            <DoneStep
              outcome={outcome}
              setup={setup}
              onAgain={() => {
                // Same competition and event: picks up new rounds, or
                // another stage if the ID is changed
                resetRun();
                goTo("source");
              }}
              onAnotherInSeason={() => {
                resetRun();
                setSetup((prev) => ({
                  ...EMPTY_SETUP,
                  seasonId: prev.seasonId,
                  platform: prev.platform,
                  importType: prev.importType,
                  leagueSpotIdType: prev.leagueSpotIdType,
                }));
                goTo("platform");
              }}
              onUpdateLater={() => {
                const id = outcome.imported.competition_id;
                resetRun();
                pickCompetition(id);
                goTo("start");
              }}
              onStartOver={startOver}
            />
          ) : (
            <Panel>
              <p className="text-sm">Nothing was imported in this session.</p>
              <Button type="button" className="mt-3" onClick={startOver}>
                Start an import
              </Button>
            </Panel>
          ))}

        {current !== "done" && (
          <div className="bg-background/90 sticky bottom-0 mt-4 flex items-center gap-3 border-t-2 py-3 backdrop-blur-md">
            {index > 0 && (
              <Button
                type="button"
                variant="ghost"
                onClick={back}
                disabled={busy !== ""}
              >
                <ArrowLeft /> Back
              </Button>
            )}
            <span className="text-muted-foreground ml-auto text-right text-sm">
              {blocker}
            </span>
            <Button
              type="submit"
              disabled={!!blocker || busy !== ""}
              className="shrink-0"
            >
              {busy ? (
                <Spinner />
              ) : current === "teams" ? (
                <CloudDownload />
              ) : null}
              {busy === "fetching"
                ? "Fetching matches..."
                : busy === "importing"
                  ? "Importing..."
                  : current === "teams"
                    ? setup.mode === "existing"
                      ? "Import and refresh"
                      : "Import"
                    : current === "source" && stale
                      ? "Fetch matches"
                      : "Next"}
              {!busy && current !== "teams" && <ArrowRight />}
            </Button>
          </div>
        )}
      </form>
    </>
  );
}

function Stepper({
  steps,
  current,
  onPick,
}: {
  steps: StepId[];
  current: number;
  onPick: (index: number) => void;
}) {
  return (
    <>
      {/* Narrow: just where you are */}
      <div className="text-muted-foreground mb-4 text-sm @3xl:hidden">
        Step {current + 1} of {steps.length}:{" "}
        <span className="text-foreground font-semibold">
          {STEP_LABELS[steps[current]]}
        </span>
      </div>
      <ol className="mb-6 hidden gap-1.5 @3xl:flex">
        {steps.map((id, i) => (
          <li key={id} className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onPick(i)}
              // Earlier steps can be revisited; later ones are reached by Next
              disabled={i >= current}
              className={cn(
                "flex w-full items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left text-sm transition-colors",
                i === current && "border-primary",
                i < current && "hover:bg-muted/50 cursor-pointer",
                i > current && "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full text-xs",
                  i < current
                    ? "bg-primary text-primary-foreground"
                    : i === current
                      ? "border-primary border-2"
                      : "border-2",
                )}
              >
                {i < current ? "✓" : i + 1}
              </span>
              <span className="truncate">{STEP_LABELS[id]}</span>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

function StepCard({
  title,
  help,
  children,
}: {
  title: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card @container rounded-xl border-2 p-4">
      <h2 className="text-lg">{title}</h2>
      {help ? (
        <p className="text-muted-foreground mb-3 text-xs">{help}</p>
      ) : (
        <div className="mb-3" />
      )}
      {children}
    </section>
  );
}

// Big pick-one cards: one question per screen, like the old wizard
function ChoiceCards<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T | "";
  onChange: (value: T) => void;
  options: { value: T; label: string; description?: string }[];
}) {
  return (
    <div
      role="radiogroup"
      className={cn(
        "grid gap-2 @md:grid-cols-2",
        options.length > 2 && "@2xl:grid-cols-3",
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex items-start gap-2.5 rounded-xl border-2 p-3 text-left transition-colors",
              active
                ? "border-primary bg-primary/10"
                : "hover:bg-muted/50 cursor-pointer",
            )}
          >
            <span
              className={cn(
                "mt-1 size-3.5 shrink-0 rounded-full border-2",
                active
                  ? "border-primary bg-primary"
                  : "border-muted-foreground",
              )}
            />
            <span className="min-w-0">
              <span className="block font-semibold">{option.label}</span>
              {option.description && (
                <span className="text-muted-foreground block text-xs">
                  {option.description}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

type SetFn = <K extends keyof Setup>(key: K, value: Setup[K]) => void;

function StartStep({
  setup,
  set,
  pickCompetition,
}: {
  setup: Setup;
  set: SetFn;
  pickCompetition: (id: string) => void;
}) {
  const { data: competitions = [] } = useAdminCompetitions();
  const competition = competitions.find((c) => c.id === setup.competitionId);
  const options = useMemo(
    () =>
      competitions.map((c) => ({
        value: c.id,
        label: `${c.name}${c.source ? ` · ${platformLabel(c.source.platform)}` : ""} · ${c.matches_count} matches`,
      })),
    [competitions],
  );

  return (
    <StepCard title="Competition">
      <ChoiceCards
        value={setup.mode}
        onChange={(v) => set("mode", v)}
        options={[
          {
            value: "new",
            label: "New competition",
          },
          {
            value: "existing",
            label: "Update existing competition",
          },
        ]}
      />
      {setup.mode === "existing" && (
        <div className="mt-4 grid gap-3 @md:grid-cols-2">
          <Field label="Competition">
            <SearchSelect
              options={options}
              value={setup.competitionId}
              onValueChange={pickCompetition}
              placeholder="Select a competition"
              searchPlaceholder="Search competitions..."
            />
          </Field>
          {competition && (
            <Field
              label="Season"
              hint={
                competition.seasons.length > 1
                  ? "New matches go into this season."
                  : undefined
              }
            >
              <SeasonSelect
                value={setup.seasonId}
                onChange={(v) => set("seasonId", v)}
                placeholder="Select a season"
                allowNone={false}
              />
            </Field>
          )}
        </div>
      )}
    </StepCard>
  );
}

function FormatFields({ setup, set }: { setup: Setup; set: SetFn }) {
  return (
    <div className="space-y-4">
      <ChoiceCards
        value={setup.importType}
        onChange={(v) => set("importType", v)}
        options={[
          {
            value: "league",
            label: "League",
          },
          {
            value: "event",
            label: "Event bracket",
          },
        ]}
      />
      {setup.platform === "leaguespot" && setup.importType === "event" && (
        <Field
          label="LeagueSpot ID type"
          hint="Season ID = current stage only."
        >
          <Segmented
            size="sm"
            value={setup.leagueSpotIdType}
            onChange={(v) => set("leagueSpotIdType", v)}
            options={[
              { value: "season", label: "Season ID" },
              { value: "stage", label: "Stage ID" },
            ]}
          />
        </Field>
      )}
    </div>
  );
}

function SeasonStep({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { data: seasons = [] } = useAdminSeasons();
  const recent = seasons.slice(0, 6);
  const older = !!value && !recent.some((s) => s.id === value);
  return (
    <div className="space-y-3">
      <ChoiceCards
        value={older ? "" : value}
        onChange={onChange}
        options={recent.map((s) => ({
          value: s.id,
          label: s.name,
          description: `${formatDate(s.start_date)} – ${formatDate(s.end_date)}`,
        }))}
      />
      <div className="flex flex-wrap items-center gap-2">
        {seasons.length > recent.length && (
          <div className="w-64">
            <SeasonSelect
              value={older ? value : ""}
              onChange={onChange}
              placeholder="An older season..."
              allowNone={false}
            />
          </div>
        )}
        <NewSeasonButton iconOnly={false} onCreated={onChange} />
      </div>
    </div>
  );
}

function EventStep({
  seasonId,
  value,
  onChange,
}: {
  seasonId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const { data: events = [] } = useAdminEvents();
  // This season's events, newest first
  const inSeason = events
    .filter((e) => e.season?.id === seasonId)
    .sort((a, b) => b.start_date.localeCompare(a.start_date))
    .slice(0, 9);
  const elsewhere = !!value && !inSeason.some((e) => e.id === value);
  return (
    <div className="space-y-3">
      {inSeason.length > 0 ? (
        <ChoiceCards
          value={elsewhere ? "" : value}
          onChange={onChange}
          options={inSeason.map((e) => ({
            value: e.id,
            label: e.name,
            description: `${formatDate(e.start_date)} – ${formatDate(e.end_date)}`,
          }))}
        />
      ) : (
        <p className="text-muted-foreground text-sm">
          No events in this season yet.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-72">
          <EventSelect
            value={elsewhere ? value : ""}
            onChange={onChange}
            placeholder="Any other event..."
          />
        </div>
        <NewEventButton seasonId={seasonId} onCreated={onChange} iconOnly={false} />
      </div>
    </div>
  );
}

function SourceStep({ setup, set }: { setup: Setup; set: SetFn }) {
  const idType = leagueSpotSourceIdType(
    setup.importType,
    setup.leagueSpotIdType,
  );
  const updating = setup.mode === "existing";
  return (
    <div className="space-y-4">
      {updating && (
        <>
          <Field label="Platform">
            <Segmented
              size="sm"
              value={setup.platform}
              onChange={(v) => {
                set("platform", v);
                set("sourceId", "");
              }}
              options={[
                { value: "faceit", label: "Faceit" },
                { value: "leaguespot", label: "LeagueSpot" },
                { value: "regentsleague", label: "Regents League" },
              ]}
            />
          </Field>
          <Field label="Format">
            <Segmented
              size="sm"
              value={setup.importType}
              onChange={(v) => set("importType", v)}
              options={[
                { value: "league", label: "League" },
                { value: "event", label: "Event bracket" },
              ]}
            />
          </Field>
          {setup.platform === "leaguespot" && setup.importType === "event" && (
            <Field label="LeagueSpot ID type">
              <Segmented
                size="sm"
                value={setup.leagueSpotIdType}
                onChange={(v) => set("leagueSpotIdType", v)}
                options={[
                  { value: "season", label: "Season ID" },
                  { value: "stage", label: "Stage ID" },
                ]}
              />
            </Field>
          )}
        </>
      )}
      {!updating && (
        <Field
          label="Competition name"
          hint="Reuses an existing competition with this name."
        >
          <Input
            autoFocus
            value={setup.competitionName}
            onChange={(e) => set("competitionName", e.target.value)}
            placeholder="e.g. NECC Fall 2026"
          />
        </Field>
      )}
      {setup.platform === "regentsleague" ? (
        <Field label="Division">
          <ChoiceCards
            value={setup.sourceId as "Elites" | "Challengers" | ""}
            onChange={(v) => set("sourceId", v)}
            options={[
              { value: "Elites", label: "Elites" },
              { value: "Challengers", label: "Challengers" },
            ]}
          />
        </Field>
      ) : (
        setup.platform && (
          <Field
            label={
              setup.platform === "faceit"
                ? "Faceit championship ID"
                : idType === "stage"
                  ? "LeagueSpot stage ID"
                  : "LeagueSpot season ID"
            }
            hint={
              setup.platform === "faceit"
                ? "From the championship's URL: faceit.com/en/championship/<ID>/..."
                : undefined
            }
          >
            <Input
              value={setup.sourceId}
              onChange={(e) => set("sourceId", e.target.value)}
              className="font-mono"
            />
          </Field>
        )
      )}
      {updating && setup.importType === "event" && (
        <Field label="Event">
          <EventSelect
            value={setup.eventId}
            onChange={(v) => set("eventId", v)}
          />
        </Field>
      )}
    </div>
  );
}

// The fetched matches, in the import's format (Faceit-shaped)
function PreviewStep({ data }: { data: RawPayload }) {
  const [open, setOpen] = useState(false);
  const items: RawPayload[] = data?.items ?? [];
  const byStatus = items.reduce<Record<string, number>>((acc, m) => {
    const status = String(m.status ?? "unknown").toLowerCase();
    acc[status] = (acc[status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <StepCard
      title={plural(items.length, "match", "matches")}
      help="Matches already imported, or with undecided teams (TBD, bye), are skipped."
    >
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {Object.entries(byStatus).map(([status, count]) => (
          <span key={status} className="bg-muted rounded-full px-2 py-0.5">
            {count} {statusLabel(status).toLowerCase()}
          </span>
        ))}
        {items.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? "Hide" : "Show"} matches
            <ChevronDown className={open ? "rotate-180" : ""} />
          </Button>
        )}
      </div>
      {open && (
        <div className="mt-3 max-h-96 overflow-y-auto rounded-xl border-2">
          {items.map((match, i) => {
            const teams = Object.values(match.teams ?? {}) as RawPayload[];
            const round = match._event_match_metadata;
            return (
              <div
                key={match.match_id ?? i}
                className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-sm last:border-b-0"
              >
                <span className="truncate">
                  {teams[0]?.name ?? "Team 1"} vs {teams[1]?.name ?? "Team 2"}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {round?.round_name && `${round.round_name} · `}
                  {String(match.status ?? "").toLowerCase()}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </StepCard>
  );
}

function DoneStep({
  outcome,
  setup,
  onAgain,
  onAnotherInSeason,
  onUpdateLater,
  onStartOver,
}: {
  outcome: Outcome;
  setup: Setup;
  onAgain: () => void;
  onAnotherInSeason: () => void;
  onUpdateLater: () => void;
  onStartOver: () => void;
}) {
  const { imported, refreshed, refreshError } = outcome;
  const skippedPicks = imported.skipped_participant_matches ?? [];
  const { data: seasons = [] } = useAdminSeasons();
  const seasonName = seasons.find((s) => s.id === setup.seasonId)?.name;
  const isEvent = setup.importType === "event";

  return (
    <div className="space-y-4">
      <StepCard title={imported.competition_name}>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-1 size-6 shrink-0 text-green-500" />
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Count n={imported.matches_imported} label="new" />
              <Count n={imported.matches_updated} label="updated" />
              <Count n={imported.matches_skipped} label="unchanged" />
              {refreshed && (
                <Count
                  n={refreshed.updated_count}
                  label={`of ${refreshed.total_processed} unfinished refreshed`}
                />
              )}
            </div>
            {imported.competition_reused && setup.mode === "new" && (
              <p className="text-sm text-amber-400">
                Added to the existing competition with this name. If that's
                wrong, delete the new matches from the Matches page.
              </p>
            )}
            {refreshed && refreshed.error_count > 0 && (
              <p className="text-sm text-amber-400">
                {plural(refreshed.error_count, "match", "matches")} couldn't be
                refreshed.
              </p>
            )}
            <Button asChild size="sm" variant="outline">
              <Link
                to={`/admin/matches?competition=${imported.competition_id}`}
              >
                See the matches
              </Link>
            </Button>
          </div>
        </div>
      </StepCard>

      {refreshError && (
        <Panel tone="danger" title="Existing matches weren't refreshed">
          <p className="text-sm">{refreshError}</p>
        </Panel>
      )}

      {skippedPicks.length > 0 && (
        <Panel
          tone="warning"
          title={`${plural(skippedPicks.length, "team pick")} couldn't be applied`}
          description="Imported as new teams; check for duplicates."
        >
          <ul className="list-inside list-disc text-sm">
            {skippedPicks.map((pick) => (
              <li key={pick.key}>
                {pick.name || pick.key}: {pick.reason}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onAgain}>
          <RefreshCw /> {isEvent ? "Re-import event" : "Import again"}
        </Button>
        {setup.mode === "new" && (
          <Button type="button" variant="outline" onClick={onAnotherInSeason}>
            <Plus /> Another in {seasonName ?? "this season"}
          </Button>
        )}
        {setup.mode === "new" && (
          <Button type="button" variant="outline" onClick={onUpdateLater}>
            <RefreshCw /> Update this competition
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onStartOver}>
          <RotateCcw /> New import
        </Button>
      </div>
    </div>
  );
}

function Count({ n, label }: { n: number; label: string }) {
  return (
    <span className="bg-muted rounded-lg px-3 py-1 text-sm">
      <span className="font-mono font-semibold">{n}</span> {label}
    </span>
  );
}
