import { NavLink } from "react-router";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { LEAGUES, type League } from "./leagueData";

export function Leagues() {
  useDocumentTitle("Leagues");

  return (
    <div className="app-container mx-4 flex justify-center">
      <div className="w-full max-w-[1000px]">
        <div className="mt-4">
          <h1>Leagues</h1>
          <p className="text-muted-foreground">
            Learn more about the leagues our platform covers.
          </p>
          <hr />
        </div>

        <div className="mt-8 flex flex-col gap-8">
          {LEAGUES.map((league) => (
            <LeagueCard key={league.slug} league={league} />
          ))}
        </div>
      </div>
    </div>
  );
}

function LeagueCard({ league }: { league: League }) {
  return (
    <Card className="bg-background w-full">
      <CardHeader>
        <div className="flex items-center gap-4">
          {league.logo ? (
            <img
              src={league.logo}
              alt={`${league.title} logo`}
              className={`size-16 shrink-0 rounded-lg object-contain sm:size-20 ${
                league.logoOnLight ? "bg-white/90 p-1.5" : ""
              }`}
            />
          ) : (
            <div className="bg-muted flex size-16 shrink-0 items-center justify-center rounded-lg text-sm font-bold sm:size-20">
              {league.abbreviation}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="mb-1 text-2xl sm:text-4xl">{league.title}</h2>
            <p className="text-muted-foreground text-sm sm:text-base">
              {league.description}
            </p>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <NavLink to={`/leagues/${league.slug}/standings`}>
              View Standings
            </NavLink>
          </Button>
          {league.website ? (
            <Button asChild variant="outline">
              <a
                href={league.website}
                target="_blank"
                rel="noopener noreferrer"
              >
                Visit Website
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              Visit Website
              <ExternalLink className="h-4 w-4" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
