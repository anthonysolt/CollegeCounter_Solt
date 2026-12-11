import { useMemo, useState } from "react";
import { Link } from "react-router";
import { RefreshCw, Search, Swords, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import { deleteCompetition, type Competition } from "@/services/api";
import {
  Empty,
  Loading,
  LoadError,
  PageHeader,
  Panel,
  Pill,
} from "../components/ui";
import { NewCompetitionButton } from "../components/selects";
import { NewSeasonButton } from "../components/dialogs";
import {
  useAdminCompetitions,
  useAdminEvents,
  useAdminSeasons,
  useRefresh,
} from "../lib/queries";
import { useConfirm, useToast } from "../lib/feedback";
import { apiError, formatDate, platformLabel } from "../lib/format";

// The backend's fixed guard against accidental deletes. The confirm dialog
// asks for the competition's name instead.
const DELETE_KEY = "confirm-delete-competition-789";

export default function CompetitionsPage() {
  const {
    data: competitions,
    isLoading,
    error,
    refetch,
  } = useAdminCompetitions();
  const { data: seasons = [] } = useAdminSeasons();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (competitions ?? []).filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.seasons.some((s) => s.name.toLowerCase().includes(q)),
    );
  }, [competitions, query]);

  return (
    <>
      <PageHeader
        title="Competitions"
        actions={
          <>
            <NewSeasonButton iconOnly={false} />
            <NewCompetitionButton />
          </>
        }
      />

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_280px]">
        <Panel
          title="Competitions"
          actions={
            <div className="relative">
              <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search..."
                className="h-9 w-56 pl-8"
              />
            </div>
          }
        >
          {error ? (
            <LoadError
              message={apiError(error, "Couldn't load competitions.")}
              onRetry={refetch}
            />
          ) : isLoading ? (
            <Loading />
          ) : filtered.length === 0 ? (
            <Empty title="No competitions" />
          ) : (
            <div className="-mx-4 -mb-4">
              {filtered.map((c) => (
                <CompetitionRow key={c.id} competition={c} />
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Seasons"
        >
          {seasons.length === 0 ? (
            <p className="text-muted-foreground text-sm">No seasons yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {seasons.map((s) => (
                <li key={s.id} className="rounded-lg border px-3 py-2">
                  <div className="font-medium">{s.name}</div>
                  <div className="text-muted-foreground text-xs">
                    {formatDate(s.start_date)} – {formatDate(s.end_date)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

function CompetitionRow({ competition: c }: { competition: Competition }) {
  const refresh = useRefresh();
  const toast = useToast();
  const confirm = useConfirm();
  const [deleting, setDeleting] = useState(false);

  const { data: events = [] } = useAdminEvents();

  const remove = async () => {
    // The backend deletes every event in the competition's seasons, not just
    // this competition's, so say exactly which
    const seasonIds = new Set(c.seasons.map((s) => s.id));
    const doomedEvents = events.filter(
      (e) => e.season && seasonIds.has(e.season.id),
    );
    const ok = await confirm({
      title: `Delete ${c.name}?`,
      description: (
        <div className="space-y-2">
          <p>
            Deletes its {c.matches_count} matches and {c.participants_count}{" "}
            team entries. Teams and players stay, but Elo the matches gave or
            took isn't reverted (run a full recalculation in Tools after).
          </p>
          {doomedEvents.length > 0 && (
            <div className="rounded-lg border-2 border-red-500/50 p-2">
              <p className="font-semibold text-red-400">
                Also deletes every event in{" "}
                {c.seasons.map((s) => s.name).join(", ")}, including ones from
                other competitions ({doomedEvents.length}):
              </p>
              <p className="text-xs">
                {doomedEvents.map((e) => e.name).join(", ")}
              </p>
            </div>
          )}
          <p>This can't be undone.</p>
        </div>
      ),
      confirmLabel: "Delete competition",
      destructive: true,
      requireText: c.name,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      const result = await deleteCompetition(c.id, DELETE_KEY);
      await refresh("competitions", "matches", "events", "teams");
      toast.success(
        `Deleted ${c.name}`,
        `${result.total_records_deleted} records removed.`,
      );
    } catch (err) {
      toast.error("Couldn't delete the competition", apiError(err, "Try again."));
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 border-t-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{c.name}</div>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
          {c.seasons.length ? (
            c.seasons.map((s) => <Pill key={s.id}>{s.name}</Pill>)
          ) : (
            <Pill>No season</Pill>
          )}
          <span>
            {c.matches_count} matches · {c.teams_count} teams
          </span>
          {c.source && (
            <span className="font-mono">
              · {platformLabel(c.source.platform)} {c.source.id}
              {c.source.import_type === "event" && " (event)"}
            </span>
          )}
        </div>
      </div>
      <div className="flex gap-1.5">
        <Button variant="outline" size="sm" asChild>
          <Link to={`/admin/matches?competition=${c.id}`}>
            <Swords /> Matches
          </Link>
        </Button>
        <Button
          variant="outline"
          size="sm"
          asChild
          title="Import new matches and refresh results from the platform"
        >
          <Link to={`/admin/import?competition=${c.id}`}>
            <RefreshCw /> Update
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={remove}
          disabled={deleting}
          className="text-red-400 hover:text-red-300"
          title="Delete competition"
        >
          {deleting ? <Spinner /> : <Trash2 />}
        </Button>
      </div>
    </div>
  );
}
