import { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router";
import { isAxiosError } from "axios";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Plus,
  Trash2,
} from "lucide-react";
import {
  fetchSeasons,
  fetchStandingsPage,
  listCompetitions,
  saveStandingsPage,
} from "@/services/api";
import type { Competition, Season } from "@/services/api";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import { LEAGUES } from "@/pages/Leagues/leagueData";

type Notification = { type: "success" | "error"; message: string };

function errorMessage(error: unknown, fallback: string) {
  return (isAxiosError(error) && error.response?.data?.error) || fallback;
}

// Which competitions each league's standings page (/leagues/<slug>/standings)
// lists, and in what order
function EditStandingsPage() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [league, setLeague] = useState("");
  // The saved list and the one being edited
  const [savedNames, setSavedNames] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [loadingPage, setLoadingPage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<Notification | null>(null);
  // The competition being added, picked by season like on Groups/Playoffs
  const [seasonId, setSeasonId] = useState("");
  const [competitionName, setCompetitionName] = useState("");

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

  const selectLeague = async (slug: string) => {
    setLeague(slug);
    setSavedNames([]);
    setNames([]);
    setLoadingPage(true);
    try {
      const page = await fetchStandingsPage(slug);
      setSavedNames(page.competition_names);
      setNames(page.competition_names);
    } catch (error) {
      setNotification({
        type: "error",
        message: errorMessage(error, "Failed to load the standings page"),
      });
    } finally {
      setLoadingPage(false);
    }
  };

  // The season's competitions not on the page yet. Same-named competitions
  // count as one league, so each name is offered once
  const seasonNames = useMemo(() => {
    const chosen = new Set(names.map((name) => name.toLowerCase()));
    const byName = new Map<string, string>();
    for (const c of competitions) {
      const name = c.name.trim();
      if (
        c.seasons.some((s) => s.id === seasonId) &&
        !chosen.has(name.toLowerCase()) &&
        !byName.has(name.toLowerCase())
      ) {
        byName.set(name.toLowerCase(), name);
      }
    }
    return [...byName.values()].sort((a, b) => a.localeCompare(b));
  }, [competitions, seasonId, names]);

  const addCompetition = () => {
    if (!competitionName) return;
    setNames((current) => [...current, competitionName]);
    setCompetitionName("");
  };

  const move = (index: number, offset: number) => {
    setNames((current) => {
      const next = [...current];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  };

  const changed =
    names.length !== savedNames.length ||
    names.some((name, index) => name !== savedNames[index]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const page = await saveStandingsPage(league, names);
      setSavedNames(page.competition_names);
      setNames(page.competition_names);
      setNotification({ type: "success", message: "Standings page saved" });
    } catch (error) {
      setNotification({
        type: "error",
        message: errorMessage(error, "Failed to save the standings page"),
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-6">
      <h2 className="mb-6 text-3xl font-bold">Standings Pages</h2>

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

      <Card>
        <CardHeader>
          <CardTitle>League</CardTitle>
          <CardDescription>
            Choose the competitions shown on a league's standings page, in
            order. When viewing a season, competitions without groups or
            playoffs that season are hidden.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1">
              <Label htmlFor="standings-page-league">League</Label>
              <Select value={league} onValueChange={selectLeague}>
                <SelectTrigger id="standings-page-league" className="w-80">
                  <SelectValue placeholder="Select a league" />
                </SelectTrigger>
                <SelectContent>
                  {LEAGUES.map((l) => (
                    <SelectItem key={l.slug} value={l.slug}>
                      {l.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {league && (
              <Button asChild variant="outline" size="sm">
                <NavLink
                  to={`/leagues/${league}/standings`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View Page
                  <ExternalLink size={14} />
                </NavLink>
              </Button>
            )}
          </div>

          {league &&
            (loadingPage ? (
              <div className="flex justify-center py-4">
                <Spinner />
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label>Competitions</Label>
                  {names.length === 0 ? (
                    <p className="text-muted-foreground text-sm">
                      No competitions on this page yet.
                    </p>
                  ) : (
                    <ol className="space-y-2">
                      {names.map((name, index) => (
                        <li
                          key={name}
                          className="flex items-center gap-2 rounded-md border px-3 py-2"
                        >
                          <span className="text-muted-foreground w-6 font-mono text-sm">
                            {index + 1}.
                          </span>
                          <span className="flex-1 truncate">{name}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="cursor-pointer"
                            disabled={index === 0}
                            onClick={() => move(index, -1)}
                            aria-label={`Move ${name} up`}
                          >
                            <ArrowUp size={16} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="cursor-pointer"
                            disabled={index === names.length - 1}
                            onClick={() => move(index, 1)}
                            aria-label={`Move ${name} down`}
                          >
                            <ArrowDown size={16} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="cursor-pointer text-red-500 hover:text-red-600"
                            onClick={() =>
                              setNames((current) =>
                                current.filter((n) => n !== name),
                              )
                            }
                            aria-label={`Remove ${name}`}
                          >
                            <Trash2 size={16} />
                          </Button>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="font-semibold">Add a competition</h3>
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="space-y-1">
                      <Label htmlFor="standings-page-season">Season</Label>
                      <Select
                        value={seasonId}
                        onValueChange={(id) => {
                          setSeasonId(id);
                          setCompetitionName("");
                        }}
                      >
                        <SelectTrigger
                          id="standings-page-season"
                          className="w-56"
                        >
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
                      <Label htmlFor="standings-page-competition">
                        Competition
                      </Label>
                      <Select
                        value={competitionName}
                        onValueChange={setCompetitionName}
                        disabled={!seasonId}
                      >
                        <SelectTrigger
                          id="standings-page-competition"
                          className="w-72"
                        >
                          <SelectValue
                            placeholder={
                              seasonId && seasonNames.length === 0
                                ? "No competitions left this season"
                                : "Select a competition"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {seasonNames.map((name) => (
                            <SelectItem key={name} value={name}>
                              {name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      variant="outline"
                      className="cursor-pointer"
                      onClick={addCompetition}
                      disabled={!competitionName}
                    >
                      <Plus size={16} />
                      Add
                    </Button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    className="cursor-pointer"
                    onClick={handleSave}
                    disabled={!changed || saving}
                  >
                    {saving ? "Saving..." : "Save"}
                  </Button>
                  <Button
                    variant="outline"
                    className="cursor-pointer"
                    onClick={() => setNames(savedNames)}
                    disabled={!changed || saving}
                  >
                    Discard Changes
                  </Button>
                </div>
              </>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}

export default EditStandingsPage;
