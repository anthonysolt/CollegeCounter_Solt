import { useLayoutEffect, useRef, useState } from "react";
import { NavLink, useParams } from "react-router";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import Logo from "@/components/Logo";
import { PlayoffBracket } from "@/components/PlayoffBracket";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useLeagueStandings,
  usePublicSeasons,
  usePublicStandingsPage,
} from "@/services/hooks";
import type { LeagueStandingsResponse } from "@/services/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { NotFoundPage } from "@/pages/Utility/NotFoundPage";
import { LEAGUES, type League } from "./leagueData";

// Standings for the competitions admins chose for a league (Admin >
// Edit/Create > Standings), at /leagues/<slug>/standings
export function LeagueCompetitionStandings() {
  const { league: slug } = useParams();
  const league = LEAGUES.find((l) => l.slug === slug);
  if (!league) return <NotFoundPage />;
  // Keyed so the chosen season resets when switching leagues
  return <LeagueStandingsContent key={league.slug} league={league} />;
}

function LeagueStandingsContent({ league }: { league: League }) {
  useDocumentTitle(`${league.abbreviation} Standings`);

  const { data: seasonsData } = usePublicSeasons({
    sort: "start_date",
    order: "desc",
    page_size: 50,
  });
  const [chosenSeasonId, setSeasonId] = useState<string | undefined>(
    import.meta.env.VITE_CURRENT_SEASON_ID || undefined,
  );
  // Without a configured season, start on the current one (or the newest)
  const seasons = seasonsData?.results;
  const seasonId =
    chosenSeasonId ?? (seasons?.find((s) => s.is_current) ?? seasons?.[0])?.id;

  // Competitions admins chose for this page that have groups or playoffs in
  // the season
  const {
    data: pageData,
    isLoading,
    error,
  } = usePublicStandingsPage(league.slug, seasonId);
  const competitionNames = pageData?.competition_names ?? [];

  return (
    <div className="app-container mx-4 flex justify-center">
      <div className="w-full max-w-[1000px]">
        <div className="mt-4">
          <NavLink
            to="/leagues"
            className="text-muted-foreground hover:text-foreground mb-2 inline-flex items-center gap-1 text-sm"
          >
            <ArrowLeft size={14} />
            All leagues
          </NavLink>
          <h1>{league.title} Standings</h1>
          <p className="text-muted-foreground">
            Group standings and playoffs, by season
          </p>
          <hr />
        </div>

        <div className="bg-card mt-8 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border-2 px-4 py-3">
          <Label htmlFor="season" className="text-base font-semibold">
            Season
          </Label>
          <Select value={seasonId} onValueChange={setSeasonId}>
            <SelectTrigger id="season" className="w-full sm:w-56">
              <SelectValue placeholder="Select a season" />
            </SelectTrigger>
            <SelectContent>
              {seasons?.map((season) => (
                <SelectItem key={season.id} value={season.id}>
                  {season.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLoading || !seasonId ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : error ? (
          <p className="text-destructive py-8 text-center">
            Failed to load standings.
          </p>
        ) : competitionNames.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center">
            No standings for this season yet.
          </p>
        ) : (
          competitionNames.map((name) => (
            <CompetitionSection
              key={`${seasonId}-${name}`}
              seasonId={seasonId}
              name={name}
            />
          ))
        )}
      </div>
    </div>
  );
}

function CompetitionSection({
  seasonId,
  name,
}: {
  seasonId: string;
  name: string;
}) {
  const { data, isLoading, error } = useLeagueStandings(seasonId, name);

  return (
    <section className="mt-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <h2>{name}</h2>
        {data?.url && (
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <a href={data.url} target="_blank" rel="noopener noreferrer">
              View on Original Platform
              <ExternalLink size={14} />
            </a>
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4">
          <Spinner />
        </div>
      ) : error ? (
        <p className="text-destructive py-4 text-center">
          Failed to load standings.
        </p>
      ) : !data || (!data.groups.length && !data.playoffs) ? (
        <p className="text-muted-foreground py-4 text-center">
          No standings set up for this competition yet.
        </p>
      ) : (
        <Tabs defaultValue={data.groups.length ? "groups" : "playoffs"}>
          <TabsList className="mb-3">
            <TabsTrigger
              value="groups"
              className="hover:text-foreground! cursor-pointer"
            >
              Groups
            </TabsTrigger>
            <TabsTrigger
              value="playoffs"
              className="hover:text-foreground! cursor-pointer"
            >
              Playoffs
            </TabsTrigger>
          </TabsList>
          <TabsContent value="groups">
            <GroupsView data={data} />
          </TabsContent>
          <TabsContent value="playoffs">
            {data.playoffs ? (
              <PlayoffBracket bracket={data.playoffs} />
            ) : (
              <p className="text-muted-foreground py-4 text-center">
                No playoff bracket set up for this competition yet.
              </p>
            )}
          </TabsContent>
        </Tabs>
      )}
    </section>
  );
}

function GroupsView({ data }: { data: LeagueStandingsResponse }) {
  if (!data.groups.length) {
    return (
      <p className="text-muted-foreground py-4 text-center">
        No groups set up for this competition yet.
      </p>
    );
  }
  return (
    <>
      <div
        className={`grid gap-4 ${data.groups.length > 1 ? "md:grid-cols-2" : ""}`}
      >
        {data.groups.map((group) => (
          <GroupTable
            key={group.id}
            group={group}
            playoffSpots={data.playoff_spots}
          />
        ))}
      </div>
      {data.playoff_spots && (
        <p className="text-muted-foreground mt-3 flex items-center gap-2 text-sm">
          <span className="border-primary inline-block h-3.5 w-3.5 shrink-0 rounded-sm border-2" />
          Top {data.playoff_spots} in each group make playoffs
        </p>
      )}
    </>
  );
}

function GroupTable({
  group,
  playoffSpots,
}: {
  group: LeagueStandingsResponse["groups"][number];
  playoffSpots: number | null;
}) {
  const spots = Math.min(playoffSpots ?? 0, group.standings.length);
  const tableRef = useRef<HTMLDivElement>(null);
  // Where the playoff box goes: from the first row's top to the last
  // qualifying row's bottom, relative to the table wrapper
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const wrapper = tableRef.current;
    if (!wrapper || spots === 0) return;
    const measure = () => {
      const rows = wrapper.querySelectorAll("tbody tr");
      const first = rows[0]?.getBoundingClientRect();
      const last = rows[spots - 1]?.getBoundingClientRect();
      if (!first || !last) return;
      const top = first.top - wrapper.getBoundingClientRect().top;
      setBox({ top, height: last.bottom - first.top });
    };
    // Also fires once on observe, for the initial measurement
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [spots, group.standings]);

  return (
    <div className="rounded-lg border">
      <h3 className="bg-muted rounded-t-lg px-3 py-2 font-semibold">
        {group.name}
      </h3>
      {group.standings.length === 0 ? (
        <p className="text-muted-foreground p-3 text-sm">No teams yet.</p>
      ) : (
        <div ref={tableRef} className="relative">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-muted-foreground w-14 text-center">
                  SEED
                </TableHead>
                <TableHead className="text-muted-foreground">TEAM</TableHead>
                <TableHead className="text-muted-foreground w-10 text-center">
                  W
                </TableHead>
                <TableHead className="text-muted-foreground w-10 text-center">
                  L
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {group.standings.map((row) => (
                <TableRow key={row.team.id}>
                  <TableCell className="text-muted-foreground text-center font-mono">
                    #{row.seed}
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-2">
                      <Logo
                        src={row.team.picture ?? undefined}
                        className="h-6 w-6 shrink-0 rounded-sm"
                        alt=""
                        type="team"
                      />
                      <NavLink
                        to={`/teams/${row.team.id}`}
                        className="truncate hover:text-blue-400 hover:underline"
                      >
                        {row.team.name}
                      </NavLink>
                    </div>
                  </TableCell>
                  <TableCell className="text-center">{row.wins}</TableCell>
                  <TableCell className="text-center">{row.losses}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {spots > 0 && box && (
            <div
              aria-hidden
              className="border-primary pointer-events-none absolute inset-x-0 rounded-lg border-2"
              style={{ top: box.top, height: box.height }}
            />
          )}
        </div>
      )}
    </div>
  );
}
