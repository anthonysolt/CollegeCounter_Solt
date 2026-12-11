import { useEffect, useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { AlertCircle, Check, Pencil, Plus, Trash2 } from "lucide-react";
import {
  createGroup,
  deleteGroup,
  fetchSeasons,
  listCompetitions,
  listGroupCandidateTeams,
  listGroups,
  updateCompetition,
  updateGroup,
} from "@/services/api";
import type {
  Competition,
  Group,
  GroupCandidateTeam,
  GroupTiebreaker,
  Season,
} from "@/services/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import EditPlayoffs from "./EditPlayoffs";
import Logo from "@/components/Logo";

const TIEBREAKERS: { value: GroupTiebreaker; label: string }[] = [
  { value: "overall_record", label: "Overall Record" },
  { value: "necc", label: "NECC Tiebreaker" },
];

type Notification = { type: "success" | "error"; message: string };

function errorMessage(error: unknown, fallback: string) {
  return (isAxiosError(error) && error.response?.data?.error) || fallback;
}

// A competition's League Standings setup for a season: its settings, groups
// (divisions) and, later, playoffs
function EditCompetition() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [competitionId, setCompetitionId] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [candidates, setCandidates] = useState<GroupCandidateTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [notification, setNotification] = useState<Notification | null>(null);

  // The group being created (editingId null) or edited
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [tiebreaker, setTiebreaker] =
    useState<GroupTiebreaker>("overall_record");
  const [teamIds, setTeamIds] = useState<Set<string>>(new Set());
  const [teamFilter, setTeamFilter] = useState("");
  const [saving, setSaving] = useState(false);

  const [urlDraft, setUrlDraft] = useState("");
  const [spotsDraft, setSpotsDraft] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    Promise.all([fetchSeasons(), listCompetitions()])
      .then(([seasonsData, competitionsData]) => {
        setSeasons(seasonsData);
        setCompetitions(competitionsData.competitions);
      })
      .catch((error) => {
        console.error("Error fetching data:", error);
        setNotification({ type: "error", message: "Failed to load data" });
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const seasonCompetitions = useMemo(
    () =>
      competitions
        .filter((c) => c.seasons.some((s) => s.id === seasonId))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [competitions, seasonId],
  );
  const competition = competitions.find((c) => c.id === competitionId);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setTiebreaker("overall_record");
    setTeamIds(new Set());
    setTeamFilter("");
  };

  const loadGroups = async (season_id: string, competition_id: string) => {
    if (!season_id || !competition_id) return;
    const scope = { season_id, competition_id };
    setLoadingGroups(true);
    try {
      const [groupsData, candidatesData] = await Promise.all([
        listGroups(scope),
        listGroupCandidateTeams(scope),
      ]);
      setGroups(groupsData);
      setCandidates(candidatesData);
    } catch (error) {
      setNotification({
        type: "error",
        message: errorMessage(error, "Failed to load groups"),
      });
    } finally {
      setLoadingGroups(false);
    }
  };

  const selectLeague = (newSeasonId: string, newCompetitionId: string) => {
    setSeasonId(newSeasonId);
    setCompetitionId(newCompetitionId);
    setGroups([]);
    setCandidates([]);
    resetForm();
    const selected = competitions.find((c) => c.id === newCompetitionId);
    setUrlDraft(selected?.url ?? "");
    setSpotsDraft(selected?.playoff_spots?.toString() ?? "");
    loadGroups(newSeasonId, newCompetitionId);
  };

  const startEditing = (group: Group) => {
    setEditingId(group.id);
    setName(group.name);
    setTiebreaker(group.tiebreaker);
    setTeamIds(new Set(group.teams.map((t) => t.id)));
    setTeamFilter("");
  };

  const toggleTeam = (teamId: string, checked: boolean) => {
    setTeamIds((current) => {
      const next = new Set(current);
      if (checked) next.add(teamId);
      else next.delete(teamId);
      return next;
    });
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setNotification({ type: "error", message: "Group name is required" });
      return;
    }
    const data = { name: name.trim(), tiebreaker, team_ids: [...teamIds] };
    setSaving(true);
    try {
      if (editingId) {
        await updateGroup(editingId, data);
      } else {
        await createGroup({
          ...data,
          season_id: seasonId,
          competition_id: competitionId,
        });
      }
      setNotification({
        type: "success",
        message: `${editingId ? "Updated" : "Created"} ${data.name}`,
      });
      resetForm();
      await loadGroups(seasonId, competitionId);
    } catch (error) {
      setNotification({
        type: "error",
        message: errorMessage(error, "Failed to save group"),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (group: Group) => {
    if (!window.confirm(`Delete ${group.name}? Its teams become ungrouped.`)) {
      return;
    }
    try {
      await deleteGroup(group.id);
      if (editingId === group.id) resetForm();
      setNotification({ type: "success", message: `Deleted ${group.name}` });
      await loadGroups(seasonId, competitionId);
    } catch (error) {
      setNotification({
        type: "error",
        message: errorMessage(error, "Failed to delete group"),
      });
    }
  };

  const spots = spotsDraft.trim() === "" ? null : Number(spotsDraft);
  const spotsValid =
    spots === null || (Number.isInteger(spots) && spots >= 1 && spots <= 100);
  const settingsChanged =
    !!competition &&
    (urlDraft.trim() !== (competition.url ?? "") ||
      spots !== competition.playoff_spots);
  const handleSaveSettings = async () => {
    if (!competition) return;
    if (!spotsValid) {
      setNotification({
        type: "error",
        message: "Playoff spots must be a whole number from 1 to 100",
      });
      return;
    }
    setSavingSettings(true);
    try {
      const saved = await updateCompetition(competition.id, {
        url: urlDraft,
        playoff_spots: spots,
      });
      setUrlDraft(saved.url ?? "");
      setSpotsDraft(saved.playoff_spots?.toString() ?? "");
      setCompetitions((current) =>
        current.map((c) =>
          c.id === competition.id
            ? {
                ...c,
                url: saved.url,
                playoff_spots: saved.playoff_spots,
              }
            : c,
        ),
      );
      setNotification({
        type: "success",
        message: "Competition settings saved",
      });
    } catch (error) {
      setNotification({
        type: "error",
        message: errorMessage(error, "Failed to save competition settings"),
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const visibleCandidates = candidates.filter((team) =>
    team.name.toLowerCase().includes(teamFilter.trim().toLowerCase()),
  );

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-6">
      <h2 className="mb-6 text-3xl font-bold">Competition Management</h2>

      {notification && (
        <div
          className={`mb-4 rounded p-4 ${
            notification.type === "success"
              ? "bg-green-100 text-green-800"
              : "bg-red-100 text-red-800"
          }`}
        >
          {notification.type === "success" ? (
            <Check className="mr-2 inline" size={16} />
          ) : (
            <AlertCircle className="mr-2 inline" size={16} />
          )}
          {notification.message}
        </div>
      )}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Competition</CardTitle>
          <CardDescription>
            Choose the season and competition to manage
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-4">
            <div className="space-y-1">
              <Label htmlFor="group-season">Season</Label>
              <Select
                value={seasonId}
                onValueChange={(id) => selectLeague(id, "")}
              >
                <SelectTrigger id="group-season" className="w-56">
                  <SelectValue placeholder="Select a season" />
                </SelectTrigger>
                <SelectContent>
                  {seasons.map((season) => (
                    <SelectItem key={season.id} value={season.id}>
                      {season.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="group-competition">Competition</Label>
              <Select
                value={competitionId}
                onValueChange={(id) => selectLeague(seasonId, id)}
                disabled={!seasonId}
              >
                <SelectTrigger id="group-competition" className="w-72">
                  <SelectValue
                    placeholder={
                      seasonId && seasonCompetitions.length === 0
                        ? "No competitions this season"
                        : "Select a competition"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {seasonCompetitions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {competition && (
            <div className="space-y-6 border-t pt-4">
              <div className="space-y-2">
                <h3 className="font-semibold">League Standings</h3>
                <div className="flex flex-wrap items-end gap-4">
                  <div className="w-full max-w-md space-y-1">
                    <Label htmlFor="league-url">
                      League Link (Original Platform)
                    </Label>
                    <Input
                      id="league-url"
                      type="url"
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="playoff-spots">Playoff Spots</Label>
                    <Input
                      id="playoff-spots"
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      value={spotsDraft}
                      onChange={(e) => setSpotsDraft(e.target.value)}
                      placeholder="None"
                      className="w-28"
                      aria-invalid={!spotsValid}
                    />
                  </div>
                </div>
                <p className="text-muted-foreground text-xs">
                  The link opens from "View on Original Platform" on League
                  Standings; leave it blank to hide the button. Playoff spots
                  outlines that many top teams in each group; leave it blank for
                  no highlight.
                </p>
              </div>

              <Button
                onClick={handleSaveSettings}
                disabled={savingSettings || !settingsChanged}
              >
                {savingSettings ? "Saving..." : "Save Settings"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {competition && (
        <Tabs defaultValue="groups">
          <TabsList className="mb-4">
            <TabsTrigger value="groups">Groups</TabsTrigger>
            <TabsTrigger value="playoffs">Playoffs</TabsTrigger>
          </TabsList>
          <TabsContent value="groups">
            {loadingGroups ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <Card className="md:col-span-1">
                  <CardHeader>
                    <CardTitle>Groups</CardTitle>
                    <CardDescription>
                      {groups.length === 0
                        ? "No groups yet"
                        : `${groups.length} group${groups.length === 1 ? "" : "s"}`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {groups.map((group) => (
                      <div
                        key={group.id}
                        className={`flex items-center justify-between gap-2 rounded-md border p-2 ${
                          editingId === group.id ? "border-primary" : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{group.name}</p>
                          <p className="text-muted-foreground text-xs">
                            {group.teams.length} teams ·{" "}
                            {
                              TIEBREAKERS.find(
                                (t) => t.value === group.tiebreaker,
                              )?.label
                            }
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => startEditing(group)}
                            aria-label={`Edit ${group.name}`}
                          >
                            <Pencil size={16} />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDelete(group)}
                            aria-label={`Delete ${group.name}`}
                          >
                            <Trash2 size={16} />
                          </Button>
                        </div>
                      </div>
                    ))}
                    {editingId && (
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={resetForm}
                      >
                        <Plus size={16} /> New Group
                      </Button>
                    )}
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle>
                      {editingId ? "Edit Group" : "Create Group"}
                    </CardTitle>
                    <CardDescription>
                      Greyed-out teams are already in another group
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1">
                      <Label htmlFor="group-name">Group Name</Label>
                      <Input
                        id="group-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Group A"
                        className="max-w-sm"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Tiebreaker</Label>
                      <RadioGroup
                        value={tiebreaker}
                        onValueChange={(v) =>
                          setTiebreaker(v as GroupTiebreaker)
                        }
                        className="flex gap-6"
                      >
                        {TIEBREAKERS.map((option) => (
                          <div
                            key={option.value}
                            className="flex items-center gap-2"
                          >
                            <RadioGroupItem
                              value={option.value}
                              id={`tiebreaker-${option.value}`}
                            />
                            <Label htmlFor={`tiebreaker-${option.value}`}>
                              {option.label}
                            </Label>
                          </div>
                        ))}
                      </RadioGroup>
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-end justify-between gap-2">
                        <Label>Teams ({teamIds.size} selected)</Label>
                        <Input
                          value={teamFilter}
                          onChange={(e) => setTeamFilter(e.target.value)}
                          placeholder="Filter teams"
                          className="h-8 max-w-48"
                        />
                      </div>
                      {candidates.length === 0 ? (
                        <p className="text-muted-foreground text-sm">
                          No teams found for this competition and season.
                        </p>
                      ) : (
                        <div className="grid max-h-96 grid-cols-1 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
                          {visibleCandidates.map((team) => {
                            const taken =
                              team.group_id !== null &&
                              team.group_id !== editingId;
                            return (
                              <label
                                key={team.id}
                                className={`flex items-center gap-2 rounded px-2 py-1 ${
                                  taken
                                    ? "cursor-not-allowed opacity-40"
                                    : "hover:bg-muted cursor-pointer"
                                }`}
                              >
                                <Checkbox
                                  checked={teamIds.has(team.id)}
                                  disabled={taken}
                                  onCheckedChange={(checked) =>
                                    toggleTeam(team.id, checked === true)
                                  }
                                />
                                <Logo
                                  src={team.picture ?? undefined}
                                  className="h-5 w-5 shrink-0 rounded-sm"
                                  alt=""
                                  type="team"
                                />
                                <span className="truncate text-sm">
                                  {team.name}
                                </span>
                                {taken && (
                                  <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                                    {team.group_name}
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <Button onClick={handleSave} disabled={saving}>
                        {saving
                          ? "Saving..."
                          : editingId
                            ? "Save Changes"
                            : "Create Group"}
                      </Button>
                      {editingId && (
                        <Button variant="outline" onClick={resetForm}>
                          Cancel
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>
          <TabsContent value="playoffs">
            <EditPlayoffs
              key={`${seasonId}-${competitionId}`}
              seasonId={seasonId}
              competitionId={competitionId}
              teams={candidates}
              notify={(type, message) => setNotification({ type, message })}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

export default EditCompetition;
