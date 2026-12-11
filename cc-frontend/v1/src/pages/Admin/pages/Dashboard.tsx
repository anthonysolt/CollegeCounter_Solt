import { useMemo } from "react";
import { Link } from "react-router";
import { CloudDownload, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PageHeader, Panel } from "../components/ui";
import SyncMetrics from "../components/SyncMetrics";
import SyncReview from "../components/SyncReview";
import { MatchRowContent } from "./Matches";
import { needsElo } from "../lib/elo";
import {
  useAdminEvents,
  useAdminMatches,
  useAdminPlayers,
  useAdminTeams,
} from "../lib/queries";

const DAY = 24 * 60 * 60 * 1000;

export default function Dashboard() {
  const { data: matches } = useAdminMatches();
  const { data: events } = useAdminEvents();
  const { data: teams } = useAdminTeams();
  const { data: players } = useAdminPlayers();

  const stats = useMemo(() => {
    if (!matches) return null;
    // Read once per data load, not on every render
    // eslint-disable-next-line react-hooks/purity
    const now = Date.now();
    return {
      live: matches.filter((m) => m.status === "in_progress").length,
      next24h: matches.filter((m) => {
        const t = new Date(m.date).getTime();
        return m.status === "scheduled" && t >= now && t - now <= DAY;
      }).length,
      missingElo: matches.filter(needsElo).length,
      recent: matches
        .filter((m) => m.status === "completed")
        .slice(0, 6),
    };
  }, [matches]);

  const eventsWithoutWinner = useMemo(
    () =>
      events?.filter(
        // eslint-disable-next-line react-hooks/purity
        (e) => new Date(e.end_date).getTime() < Date.now() && !e.winner,
      ).length,
    [events],
  );

  return (
    <>
      <PageHeader
        title="Admin"
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/admin/matches/new">
                <Plus /> New match
              </Link>
            </Button>
            <Button asChild>
              <Link to="/admin/import">
                <CloudDownload /> Import
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 @xl:grid-cols-3 @5xl:grid-cols-6">
        <Tile
          to="/admin/matches?status=in_progress"
          label="Live now"
          value={stats?.live}
          tone={stats?.live ? "live" : undefined}
        />
        <Tile
          to="/admin/matches?status=scheduled&sort=oldest"
          label="Starting in 24h"
          value={stats?.next24h}
        />
        <Tile
          to="/admin/matches?elo=missing"
          label="Completed, no Elo"
          value={stats?.missingElo}
          tone={stats?.missingElo ? "warn" : undefined}
        />
        <Tile
          to="/admin/events?show=nowinner"
          label="Ended, no winner"
          value={eventsWithoutWinner}
          tone={eventsWithoutWinner ? "warn" : undefined}
        />
        <Tile to="/admin/teams" label="Teams" value={teams?.length} />
        <Tile to="/admin/players" label="Players" value={players?.length} />
      </div>

      <div className="grid gap-4 @5xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Panel
            title="Matches needing review"
          >
            <SyncReview />
          </Panel>
          <Panel
            title="Match auto-update"
          >
            <SyncMetrics />
          </Panel>
        </div>
        <Panel
          title="Latest results"
          actions={
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/matches?status=completed">All</Link>
            </Button>
          }
        >
          <div className="-mx-4 -mb-4">
            {stats?.recent.map((m) => (
              <Link
                key={m.id}
                to={`/admin/matches/${m.id}`}
                className="hover:bg-muted/50 block border-t-2 px-4 py-2"
              >
                <MatchRowContent match={m} />
              </Link>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}

function Tile({
  to,
  label,
  value,
  tone,
}: {
  to: string;
  label: string;
  value?: number;
  tone?: "warn" | "live";
}) {
  return (
    <Link
      to={to}
      className={cn(
        "bg-card hover:bg-muted/40 rounded-xl border-2 px-4 py-3 transition-colors",
        tone === "warn" && "border-amber-500/50",
        tone === "live" && "border-red-500/50",
      )}
    >
      <div className="text-muted-foreground text-sm">{label}</div>
      <div
        className={cn(
          "font-mono text-3xl font-semibold",
          tone === "warn" && "text-amber-400",
          tone === "live" && "text-red-400",
        )}
      >
        {value ?? "–"}
      </div>
    </Link>
  );
}
