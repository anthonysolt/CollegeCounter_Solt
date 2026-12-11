import { NavLink } from "react-router";
import Logo from "@/components/Logo";
import type {
  PlayoffBracket as Bracket,
  PlayoffSlot,
  PlayoffTeam,
} from "@/services/api";

export interface SlotKey {
  round: number;
  position: number;
}

interface PlayoffBracketProps {
  bracket: Bracket;
  // Admin editing: slots become buttons, and the selected one is outlined
  onSlotClick?: (slot: SlotKey) => void;
  selected?: SlotKey | null;
}

// Single-elimination bracket, one column per round. Every slot takes an
// equal share of its column's height, so a slot sits level with the middle
// of the two slots feeding it; the connector lines rely on that.
export function PlayoffBracket({
  bracket,
  onSlotClick,
  selected,
}: PlayoffBracketProps) {
  const filled = new Map(
    bracket.slots.map((slot) => [`${slot.round}-${slot.position}`, slot]),
  );
  const rounds = Array.from({ length: bracket.rounds }, (_, i) => i + 1);

  const cell = (round: number, position: number) => (
    <div key={position} className="relative flex flex-1 items-center py-2">
      {round > 1 && (
        <div className="bg-border absolute top-1/2 -left-4 h-0.5 w-4" />
      )}
      <SlotCard
        slot={filled.get(`${round}-${position}`)}
        selected={selected?.round === round && selected?.position === position}
        onClick={onSlotClick && (() => onSlotClick({ round, position }))}
      />
    </div>
  );

  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max gap-8">
        {rounds.map((round) => {
          const count = 2 ** (bracket.rounds - round);
          const positions = Array.from({ length: count }, (_, i) => i + 1);
          return (
            <div key={round} className="flex w-56 flex-col">
              <h4 className="text-muted-foreground mb-1 text-center text-xs font-semibold tracking-wide uppercase">
                {bracket.round_names[round - 1]}
              </h4>
              <div className="flex flex-1 flex-col">
                {round === bracket.rounds
                  ? positions.map((position) => cell(round, position))
                  : // Pairs feeding the same next-round slot, joined by a "]"
                    Array.from({ length: count / 2 }, (_, pair) => (
                      <div key={pair} className="relative flex flex-1 flex-col">
                        {cell(round, pair * 2 + 1)}
                        {cell(round, pair * 2 + 2)}
                        <div className="border-border absolute top-1/4 -right-4 bottom-1/4 w-4 rounded-r-md border-y-2 border-r-2" />
                      </div>
                    ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SlotCard({
  slot,
  selected,
  onClick,
}: {
  slot?: PlayoffSlot;
  selected: boolean;
  onClick?: () => void;
}) {
  const match = slot?.match;
  const played =
    match && (match.status === "completed" || match.status === "in_progress");

  const rows = match ? (
    <>
      <TeamRow
        team={match.team1}
        score={played ? match.score_team1 : undefined}
        result={result(match.winner_id, match.team1.id)}
      />
      <TeamRow
        team={match.team2}
        score={played ? match.score_team2 : undefined}
        result={result(match.winner_id, match.team2.id)}
      />
    </>
  ) : slot?.bye_team ? (
    <>
      <TeamRow team={slot.bye_team} result="winner" />
      <PlaceholderRow label="BYE" />
    </>
  ) : (
    <>
      <PlaceholderRow label="TBD" />
      <PlaceholderRow label="TBD" />
    </>
  );

  const className = `bg-card block w-full divide-y rounded-lg border-2 text-left text-sm transition-colors ${
    selected ? "border-primary" : "hover:border-muted-foreground/50"
  }`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${className} cursor-pointer`}
      >
        {rows}
      </button>
    );
  }
  if (match) {
    return (
      <NavLink to={`/matches/${match.id}`} className={className}>
        {rows}
      </NavLink>
    );
  }
  return <div className={className}>{rows}</div>;
}

type Result = "winner" | "loser" | "undecided";

function result(winnerId: string | null, teamId: string): Result {
  if (!winnerId) return "undecided";
  return winnerId === teamId ? "winner" : "loser";
}

function TeamRow({
  team,
  score,
  result,
}: {
  team: PlayoffTeam;
  score?: number;
  result: Result;
}) {
  return (
    <div
      className={`flex items-center gap-2 px-2 py-1.5 ${
        result === "winner"
          ? "font-semibold"
          : result === "loser"
            ? "text-muted-foreground"
            : ""
      }`}
    >
      <Logo
        src={team.picture ?? undefined}
        className="h-5 w-5 shrink-0 rounded-sm"
        alt=""
        type="team"
      />
      <span className="min-w-0 flex-1 truncate">{team.name}</span>
      {score !== undefined && <span className="font-mono">{score}</span>}
    </div>
  );
}

function PlaceholderRow({ label }: { label: string }) {
  return (
    <div className="text-muted-foreground flex items-center gap-2 px-2 py-1.5">
      <span className="h-5 w-5 shrink-0" />
      <span className="text-xs tracking-wide">{label}</span>
    </div>
  );
}
