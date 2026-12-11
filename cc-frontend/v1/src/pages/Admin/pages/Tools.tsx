import { useState } from "react";
import {
  Activity,
  Calculator,
  Camera,
  DatabaseZap,
  History,
  RadioTower,
  RefreshCw,
  RotateCcw,
  UserRoundCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import {
  calculateTeamElos,
  clearDatabase,
  createRankingSnapshot,
  recalculateAllElos,
  resetPlayerElo,
  updateMatches,
  updatePlayerElo,
} from "@/services/api";
import { PageHeader, Panel } from "../components/ui";
import { useRefresh, type AdminDataKey } from "../lib/queries";
import { usePersistentState } from "../lib/persist";
import { useConfirm, useToast, type ConfirmOptions } from "../lib/feedback";
import { ago, apiError } from "../lib/format";

// The backend's fixed guard against an accidental wipe
const CLEAR_KEY = "confirm-database-clear-123";

interface Action {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  button: string;
  variant?: "default" | "outline" | "destructive" | "secondary";
  confirm?: ConfirmOptions;
  run: () => Promise<string>;
  refreshes: AdminDataKey[];
}

const SECTIONS: { title: string; actions: Action[] }[] = [
  {
    title: "Matches",
    actions: [
      {
        id: "update-matches",
        icon: <RefreshCw />,
        title: "Refresh unfinished matches",
        description:
          "Fetches the latest results and times from each platform for scheduled and live matches.",
        button: "Refresh all",
        run: async () => {
          const r = await updateMatches({ auto_detect: true, status_filter: "" });
          return `${r.updated_count} of ${r.total_processed} updated, ${r.error_count} errors.`;
        },
        refreshes: ["matches", "teams"],
      },
      {
        id: "update-live",
        icon: <RadioTower />,
        title: "Refresh live matches",
        description: "Only matches in progress; quicker during a busy night.",
        button: "Refresh live",
        variant: "outline",
        run: async () => {
          const r = await updateMatches({
            auto_detect: false,
            status_filter: "in_progress",
          });
          return `${r.updated_count} of ${r.total_processed} updated, ${r.error_count} errors.`;
        },
        refreshes: ["matches", "teams"],
      },
    ],
  },
  {
    title: "Rankings",
    actions: [
      {
        id: "snapshot",
        icon: <Camera />,
        title: "Take a ranking snapshot",
        description:
          "Saves the current Elo of every team active in the newest season as that season's latest rankings. Rank changes on the site compare against the latest snapshot.",
        button: "Take snapshot",
        confirm: {
          title: "Take a ranking snapshot now?",
          description:
            "It becomes the latest week on the Rankings page, and rank changes are measured from it.",
          confirmLabel: "Take snapshot",
        },
        run: async () => {
          const r = await createRankingSnapshot();
          return `Ranked ${r.teams_ranked} teams in ${r.season_name}.`;
        },
        refreshes: [],
      },
    ],
  },
  {
    title: "Player Elo",
    actions: [
      {
        id: "player-elo",
        icon: <UserRoundCheck />,
        title: "Update player Elo from Faceit",
        description: "Fetches each player's current Faceit Elo and level.",
        button: "Update players",
        run: async () => {
          const r = await updatePlayerElo(import.meta.env.VITE_FACEIT_API_KEY);
          return `${r.updated_players} players updated, ${r.not_found ?? 0} not found on Faceit.`;
        },
        refreshes: ["players"],
      },
      {
        id: "reset-player-elo",
        icon: <RotateCcw />,
        title: "Reset player Elo",
        description: "Sets every player's Elo back to the default.",
        button: "Reset",
        variant: "destructive",
        confirm: {
          title: "Reset every player's Elo?",
          description: "Run “Update player Elo from Faceit” after to restore it.",
          confirmLabel: "Reset player Elo",
          destructive: true,
        },
        run: async () => {
          const r = await resetPlayerElo();
          return `${r.updated_players} players reset.`;
        },
        refreshes: ["players"],
      },
    ],
  },
  {
    title: "Team Elo",
    actions: [
      {
        id: "team-elo-default",
        icon: <Calculator />,
        title: "Seed new teams from players",
        description:
          "Teams still at the default 1000 get a starting Elo from their active (not benched) players' Faceit Elo.",
        button: "Seed new teams",
        variant: "outline",
        confirm: {
          title: "Seed teams at 1000 Elo from their players?",
          confirmLabel: "Seed teams",
        },
        run: async () => {
          const r = await calculateTeamElos({
            only_default_elo: true,
            default_elo: 1000,
          });
          return `${r.updated_teams} teams seeded; ${r.teams_without_enough_players ?? 0} had too few players.`;
        },
        refreshes: ["teams"],
      },
      {
        id: "team-elo-all",
        icon: <Calculator />,
        title: "Re-seed every team from players",
        description:
          "Overwrites every team's Elo with one calculated from its players, discarding match history.",
        button: "Re-seed all",
        variant: "destructive",
        confirm: {
          title: "Overwrite every team's Elo from players?",
          description:
            "Elo earned from matches is replaced. To rebuild from matches instead, use “Rebuild from match history”.",
          confirmLabel: "Overwrite team Elo",
          destructive: true,
          requireText: "overwrite",
        },
        run: async () => {
          const r = await calculateTeamElos({
            only_default_elo: false,
            default_elo: 1000,
          });
          return `${r.updated_teams} of ${r.total_teams_processed ?? "?"} teams updated; ${r.teams_without_enough_players ?? 0} had too few players.`;
        },
        refreshes: ["teams"],
      },
      {
        id: "apply-missing",
        icon: <History />,
        title: "Apply missing Elo",
        description:
          "Applies Elo for completed matches that never got it, oldest first. Matches already applied are left alone. The dashboard shows how many there are.",
        button: "Apply missing",
        variant: "secondary",
        run: async () => {
          const r = await recalculateAllElos({
            reset_to_default: false,
            default_elo: 1000,
          });
          return `${r.summary.processed_count} matches applied, ${r.summary.error_count} errors.`;
        },
        refreshes: ["teams", "matches"],
      },
      {
        id: "rebuild",
        icon: <History />,
        title: "Rebuild from match history",
        description:
          "Resets every team to 1000 and replays every completed match in date order. Use after fixing old results, reverting Elo or deleting a competition. Replaces Elo seeded from players. Can take minutes.",
        button: "Rebuild",
        variant: "destructive",
        confirm: {
          title: "Rebuild all team Elo from match history?",
          description:
            "Every team goes back to 1000, then every completed match is replayed in date order. Elo seeded from players is lost. This can take several minutes; keep this tab open.",
          confirmLabel: "Rebuild Elo",
          destructive: true,
          requireText: "rebuild",
        },
        run: async () => {
          const r = await recalculateAllElos({
            reset_to_default: true,
            default_elo: 1000,
          });
          return `${r.summary.processed_count} matches replayed, ${r.summary.error_count} errors, ${r.total_elo_changes} Elo changes.`;
        },
        refreshes: ["teams", "matches"],
      },
    ],
  },
];

export default function ToolsPage() {
  return (
    <>
      <PageHeader
        title="Tools"
      />
      <div className="space-y-4">
        {SECTIONS.map((section) => (
          <Panel
            key={section.title}
            title={section.title}
          >
            <div className="grid gap-3 @2xl:grid-cols-2">
              {section.actions.map((action) => (
                <ActionCard key={action.id} action={action} />
              ))}
            </div>
          </Panel>
        ))}
        <DangerZone />
      </div>
    </>
  );
}

function ActionCard({ action }: { action: Action }) {
  const [running, setRunning] = useState(false);
  // The last result stays on the card, even through a reload
  const [last, setLast] = usePersistentState<{
    ok: boolean;
    text: string;
    at: string;
  } | null>(`tools:${action.id}`, null);
  const confirm = useConfirm();
  const toast = useToast();
  const refresh = useRefresh();

  const run = async () => {
    if (action.confirm && !(await confirm(action.confirm))) return;
    setRunning(true);
    try {
      const text = await action.run();
      setLast({ ok: true, text, at: new Date().toISOString() });
      toast.success(action.title, text);
      await refresh(...action.refreshes);
    } catch (err) {
      const text = apiError(err, "It failed.");
      setLast({ ok: false, text, at: new Date().toISOString() });
      toast.error(`${action.title} failed`, text);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex flex-col rounded-xl border-2 p-3">
      <div className="mb-1 flex items-center gap-2 font-semibold [&_svg]:size-4">
        {action.icon}
        {action.title}
      </div>
      <p className="text-muted-foreground mb-3 flex-1 text-sm">
        {action.description}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant={action.variant ?? "default"}
          size="sm"
          onClick={run}
          disabled={running}
        >
          {running && <Spinner />}
          {running ? "Running..." : action.button}
        </Button>
        {last && !running && (
          <span
            className={`text-xs ${last.ok ? "text-muted-foreground" : "text-red-400"}`}
          >
            {last.ok ? "Last run" : "Failed"} {ago(last.at)}: {last.text}
          </span>
        )}
      </div>
    </div>
  );
}

function DangerZone() {
  const [clearing, setClearing] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const refresh = useRefresh();

  const clear = async () => {
    const ok = await confirm({
      title: "Clear the whole database?",
      description:
        "Deletes every match, team, player, participant, event and ranking. Only seasons and competitions are kept. Meant for a local test database, not the live site. This can't be undone.",
      confirmLabel: "Delete everything",
      destructive: true,
      requireText: "delete everything",
    });
    if (!ok) return;
    setClearing(true);
    try {
      const r = await clearDatabase(CLEAR_KEY);
      await refresh("matches", "teams", "players", "events", "competitions");
      toast.success("Database cleared", r.message);
    } catch (err) {
      toast.error("Couldn't clear the database", apiError(err, "Try again."));
    } finally {
      setClearing(false);
    }
  };

  return (
    <Panel
      tone="danger"
      title="Danger zone"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-red-500/30 p-3">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            <DatabaseZap className="size-4" /> Clear database
          </div>
          <p className="text-muted-foreground text-sm">
            Wipes all match, team and player data. For testing only.
          </p>
        </div>
        <Button variant="destructive" size="sm" onClick={clear} disabled={clearing}>
          {clearing ? <Spinner /> : <Activity />} Clear database
        </Button>
      </div>
    </Panel>
  );
}
