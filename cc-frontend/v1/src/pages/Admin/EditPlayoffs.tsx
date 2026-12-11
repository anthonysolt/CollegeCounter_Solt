import { useEffect, useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { Trash2 } from "lucide-react";
import {
  deletePlayoffBracket,
  getPlayoffBracket,
  listPlayoffCandidateMatches,
  savePlayoffBracket,
  setPlayoffSlot,
} from "@/services/api";
import type {
  GroupCandidateTeam,
  PlayoffBracket as Bracket,
  PlayoffMatch,
} from "@/services/api";
import { PlayoffBracket, type SlotKey } from "@/components/PlayoffBracket";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/shadcn-io/spinner";

const MIN_TEAMS = 2;
const MAX_TEAMS = 64;

type SlotType = "match" | "bye" | "empty";

function errorMessage(error: unknown, fallback: string) {
  return (isAxiosError(error) && error.response?.data?.error) || fallback;
}

function slotLabel(bracket: Bracket, slot: SlotKey) {
  return `${bracket.round_names[slot.round - 1]} #${slot.position}`;
}

// The rounds and slot counts a team count gives (mirrors cc/playoffs.py)
function bracketRounds(teamCount: number) {
  return Math.max(1, Math.ceil(Math.log2(teamCount)));
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

// Playoff bracket editor for one competition season (Admin → Competition).
// Mount with a key per competition season so its state starts fresh.
function EditPlayoffs({
  seasonId,
  competitionId,
  teams,
  notify,
}: {
  seasonId: string;
  competitionId: string;
  // Teams that can get a bye: the competition season's candidate teams
  teams: GroupCandidateTeam[];
  notify: (type: "success" | "error", message: string) => void;
}) {
  const scope = { season_id: seasonId, competition_id: competitionId };
  const [bracket, setBracket] = useState<Bracket | null>(null);
  const [loading, setLoading] = useState(true);
  const [teamCountDraft, setTeamCountDraft] = useState("8");
  const [savingBracket, setSavingBracket] = useState(false);

  const [selected, setSelected] = useState<SlotKey | null>(null);
  const [slotType, setSlotType] = useState<SlotType>("match");
  const [matchId, setMatchId] = useState("");
  const [byeTeamId, setByeTeamId] = useState("");
  const [savingSlot, setSavingSlot] = useState(false);

  const [matches, setMatches] = useState<PlayoffMatch[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [allCompetitions, setAllCompetitions] = useState(false);
  const [matchFilter, setMatchFilter] = useState("");

  useEffect(() => {
    Promise.all([getPlayoffBracket(scope), listPlayoffCandidateMatches(scope)])
      .then(([bracketData, matchData]) => {
        setBracket(bracketData);
        if (bracketData) setTeamCountDraft(String(bracketData.team_count));
        setMatches(matchData);
      })
      .catch((error) =>
        notify("error", errorMessage(error, "Failed to load playoffs")),
      )
      .finally(() => {
        setLoading(false);
        setLoadingMatches(false);
      });
    // Loads once; the parent remounts this per competition season
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleAllCompetitions = async (all: boolean) => {
    setAllCompetitions(all);
    setLoadingMatches(true);
    try {
      setMatches(
        await listPlayoffCandidateMatches(
          all ? { season_id: seasonId } : scope,
        ),
      );
    } catch (error) {
      notify("error", errorMessage(error, "Failed to load matches"));
    } finally {
      setLoadingMatches(false);
    }
  };

  const slotAt = (key: SlotKey) =>
    bracket?.slots.find(
      (s) => s.round === key.round && s.position === key.position,
    );

  const selectSlot = (key: SlotKey) => {
    setSelected(key);
    const slot = slotAt(key);
    setSlotType(slot?.match ? "match" : slot?.bye_team ? "bye" : "empty");
    setMatchId(slot?.match?.id ?? "");
    setByeTeamId(slot?.bye_team?.id ?? "");
  };

  // Matches already placed elsewhere in the bracket, by match ID
  const usedMatches = useMemo(() => {
    const used = new Map<string, SlotKey>();
    for (const slot of bracket?.slots ?? []) {
      if (slot.match) used.set(slot.match.id, slot);
    }
    return used;
  }, [bracket]);

  const filter = matchFilter.trim().toLowerCase();
  const visibleMatches = matches.filter(
    (m) =>
      !filter ||
      m.team1.name.toLowerCase().includes(filter) ||
      m.team2.name.toLowerCase().includes(filter) ||
      (m.competition_name ?? "").toLowerCase().includes(filter),
  );
  // The selected slot's bye team stays pickable even if it's no longer a candidate
  const currentBye = selected ? slotAt(selected)?.bye_team : undefined;
  const byeOptions =
    currentBye && !teams.some((t) => t.id === currentBye.id)
      ? [
          ...teams,
          {
            ...currentBye,
            school_name: null,
            group_id: null,
            group_name: null,
          },
        ]
      : teams;

  const teamCount = Number(teamCountDraft);
  const teamCountValid =
    Number.isInteger(teamCount) &&
    teamCount >= MIN_TEAMS &&
    teamCount <= MAX_TEAMS;

  const handleSaveBracket = async () => {
    if (!teamCountValid) {
      notify(
        "error",
        `Teams must be a whole number from ${MIN_TEAMS} to ${MAX_TEAMS}`,
      );
      return;
    }
    if (bracket) {
      const rounds = bracketRounds(teamCount);
      const lost = bracket.slots.filter(
        (s) => s.round > rounds || s.position > 2 ** (rounds - s.round),
      ).length;
      if (
        lost > 0 &&
        !window.confirm(
          `Resizing removes ${lost} filled slot${lost === 1 ? "" : "s"} that no longer fit. Continue?`,
        )
      ) {
        return;
      }
    }
    setSavingBracket(true);
    try {
      const saved = await savePlayoffBracket({
        ...scope,
        team_count: teamCount,
      });
      setBracket(saved.bracket);
      setSelected(null);
      notify("success", bracket ? "Bracket resized" : "Bracket created");
    } catch (error) {
      notify("error", errorMessage(error, "Failed to save bracket"));
    } finally {
      setSavingBracket(false);
    }
  };

  const handleDeleteBracket = async () => {
    if (!bracket) return;
    if (
      !window.confirm("Delete this bracket? The matches themselves are kept.")
    ) {
      return;
    }
    try {
      await deletePlayoffBracket(bracket.id);
      setBracket(null);
      setSelected(null);
      notify("success", "Bracket deleted");
    } catch (error) {
      notify("error", errorMessage(error, "Failed to delete bracket"));
    }
  };

  const saveSlot = async (type: SlotType) => {
    if (!bracket || !selected) return;
    if (type === "match" && !matchId) {
      notify("error", "Pick a match for this slot");
      return;
    }
    if (type === "bye" && !byeTeamId) {
      notify("error", "Pick the team that gets the bye");
      return;
    }
    setSavingSlot(true);
    try {
      const updated = await setPlayoffSlot(bracket.id, {
        ...selected,
        ...(type === "match" && { match_id: matchId }),
        ...(type === "bye" && { bye_team_id: byeTeamId }),
      });
      setBracket(updated);
      if (type === "empty") {
        setSlotType("empty");
        setMatchId("");
        setByeTeamId("");
      }
      notify(
        "success",
        `${slotLabel(bracket, selected)} ${type === "empty" ? "cleared" : "saved"}`,
      );
    } catch (error) {
      notify("error", errorMessage(error, "Failed to save slot"));
    } finally {
      setSavingSlot(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  }

  const teamCountInput = (
    <div className="space-y-1">
      <Label htmlFor="bracket-teams">Teams in Bracket</Label>
      <Input
        id="bracket-teams"
        type="number"
        min={MIN_TEAMS}
        max={MAX_TEAMS}
        step={1}
        value={teamCountDraft}
        onChange={(e) => setTeamCountDraft(e.target.value)}
        className="w-28"
        aria-invalid={!teamCountValid}
      />
    </div>
  );

  if (!bracket) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Playoffs</CardTitle>
          <CardDescription>
            No bracket yet. Choose how many teams make playoffs to create a
            single-elimination bracket.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-end gap-4">
          {teamCountInput}
          <Button onClick={handleSaveBracket} disabled={savingBracket}>
            {savingBracket ? "Creating..." : "Create Bracket"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const byesPlaced = bracket.slots.filter((s) => s.bye_team).length;
  const selectedSlot = selected ? slotAt(selected) : undefined;
  const roundCount = 2 ** (bracket.rounds - (selected?.round ?? 1));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Bracket</CardTitle>
          <CardDescription>
            {bracket.team_count} teams · {bracket.rounds}{" "}
            {bracket.rounds === 1 ? "round" : "rounds"}
            {bracket.byes_needed > 0 &&
              ` · ${byesPlaced} of ${bracket.byes_needed} byes placed`}
            . Click a slot to fill it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            {teamCountInput}
            <Button
              variant="outline"
              onClick={handleSaveBracket}
              disabled={savingBracket || teamCount === bracket.team_count}
            >
              {savingBracket ? "Saving..." : "Resize"}
            </Button>
            <Button
              variant="ghost"
              className="text-destructive ml-auto"
              onClick={handleDeleteBracket}
            >
              <Trash2 size={16} /> Delete Bracket
            </Button>
          </div>
          <PlayoffBracket
            bracket={bracket}
            onSlotClick={selectSlot}
            selected={selected}
          />
        </CardContent>
      </Card>

      {selected && (
        <Card>
          <CardHeader>
            <CardTitle>Edit {slotLabel(bracket, selected)}</CardTitle>
            <CardDescription>
              {selectedSlot?.bye_team
                ? `${selectedSlot.bye_team.name} has a bye here. Pick a match to replace it.`
                : "Map this slot to an existing match, give a team a bye, or leave it TBD."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-4">
              <div className="space-y-1">
                <Label htmlFor="slot-round">Stage</Label>
                <Select
                  value={String(selected.round)}
                  onValueChange={(v) =>
                    selectSlot({ round: Number(v), position: 1 })
                  }
                >
                  <SelectTrigger id="slot-round" className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {bracket.round_names.map((name, i) => (
                      <SelectItem key={name} value={String(i + 1)}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="slot-position">Position</Label>
                <Select
                  value={String(selected.position)}
                  onValueChange={(v) =>
                    selectSlot({ round: selected.round, position: Number(v) })
                  }
                >
                  <SelectTrigger id="slot-position" className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: roundCount }, (_, i) => (
                      <SelectItem key={i} value={String(i + 1)}>
                        #{i + 1}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <RadioGroup
              value={slotType}
              onValueChange={(v) => setSlotType(v as SlotType)}
              className="flex gap-6"
            >
              {(
                [
                  ["match", "Match"],
                  ["bye", "Bye"],
                  ["empty", "TBD"],
                ] as const
              ).map(([value, label]) => (
                <div key={value} className="flex items-center gap-2">
                  <RadioGroupItem
                    value={value}
                    id={`slot-type-${value}`}
                    disabled={value === "bye" && selected.round !== 1}
                  />
                  <Label htmlFor={`slot-type-${value}`}>{label}</Label>
                </div>
              ))}
            </RadioGroup>
            {selected.round !== 1 && (
              <p className="text-muted-foreground -mt-2 text-xs">
                Byes can only be in the first round.
              </p>
            )}

            {slotType === "match" && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Input
                    value={matchFilter}
                    onChange={(e) => setMatchFilter(e.target.value)}
                    placeholder="Filter by team or competition"
                    className="h-8 max-w-64"
                  />
                  <div className="flex items-center gap-2">
                    <Switch
                      id="all-competitions"
                      checked={allCompetitions}
                      onCheckedChange={toggleAllCompetitions}
                    />
                    <Label htmlFor="all-competitions">
                      All competitions this season
                    </Label>
                  </div>
                </div>
                {loadingMatches ? (
                  <div className="flex justify-center py-4">
                    <Spinner />
                  </div>
                ) : visibleMatches.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    No matches found.{" "}
                    {!allCompetitions &&
                      'Playoff matches imported as their own competition show with "All competitions" on.'}
                  </p>
                ) : (
                  <div className="max-h-80 space-y-1 overflow-y-auto rounded-md border p-2">
                    {visibleMatches.map((m) => {
                      const usedAt = usedMatches.get(m.id);
                      const taken =
                        usedAt &&
                        !(
                          usedAt.round === selected.round &&
                          usedAt.position === selected.position
                        );
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!!taken}
                          onClick={() => setMatchId(m.id)}
                          className={`flex w-full items-center gap-3 rounded-md border-2 px-2 py-1.5 text-left text-sm ${
                            matchId === m.id
                              ? "border-primary"
                              : "border-transparent"
                          } ${taken ? "cursor-not-allowed opacity-40" : "hover:bg-muted cursor-pointer"}`}
                        >
                          <span className="text-muted-foreground w-14 shrink-0 text-xs">
                            {formatDate(m.date)}
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            {m.team1.name} vs {m.team2.name}
                            {m.status === "completed" &&
                              ` (${m.score_team1}-${m.score_team2})`}
                          </span>
                          <span className="text-muted-foreground shrink-0 text-xs">
                            {taken
                              ? `In ${slotLabel(bracket, usedAt)}`
                              : m.competition_name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {slotType === "bye" && (
              <div className="space-y-1">
                <Label htmlFor="bye-team">Team with the Bye</Label>
                <Select value={byeTeamId} onValueChange={setByeTeamId}>
                  <SelectTrigger id="bye-team" className="w-72">
                    <SelectValue placeholder="Select a team" />
                  </SelectTrigger>
                  <SelectContent>
                    {byeOptions.map((team) => (
                      <SelectItem key={team.id} value={team.id}>
                        {team.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex gap-2">
              <Button onClick={() => saveSlot(slotType)} disabled={savingSlot}>
                {savingSlot ? "Saving..." : "Save Slot"}
              </Button>
              {selectedSlot?.bye_team && slotType === "bye" && (
                <Button variant="outline" onClick={() => setSlotType("match")}>
                  Replace with Match
                </Button>
              )}
              {selectedSlot && (
                <Button
                  variant="ghost"
                  onClick={() => saveSlot("empty")}
                  disabled={savingSlot}
                >
                  Clear Slot
                </Button>
              )}
              <Button variant="ghost" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default EditPlayoffs;
