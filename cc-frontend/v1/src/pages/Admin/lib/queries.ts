import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAdminCustomEvents,
  fetchAllMatches,
  fetchAllPlayers,
  fetchAllTeams,
  fetchPublicEvents,
  fetchSeasons,
  listCompetitions,
  type CustomEvent,
  type PublicEvent,
} from "@/services/api";

// Admin lists are fetched whole and filtered in the browser. They're shared
// through the query cache, so moving between pages doesn't refetch them, and
// a mutation refreshes just the lists it touched (see useRefresh).
const STALE_MS = 60_000;

export const adminKeys = {
  teams: ["admin", "teams"] as const,
  players: ["admin", "players"] as const,
  matches: ["admin", "matches"] as const,
  seasons: ["admin", "seasons"] as const,
  competitions: ["admin", "competitions"] as const,
  events: ["admin", "events"] as const,
};

export type AdminDataKey = keyof typeof adminKeys;

const listOptions = {
  staleTime: STALE_MS,
  // The match list is large; don't refetch it every time the tab regains focus
  refetchOnWindowFocus: false,
};

export const useAdminTeams = () =>
  useQuery({ queryKey: adminKeys.teams, queryFn: fetchAllTeams, ...listOptions });

export const useAdminPlayers = () =>
  useQuery({
    queryKey: adminKeys.players,
    queryFn: fetchAllPlayers,
    ...listOptions,
  });

export const useAdminMatches = () =>
  useQuery({
    queryKey: adminKeys.matches,
    queryFn: fetchAllMatches,
    ...listOptions,
  });

export const useAdminSeasons = () =>
  useQuery({
    queryKey: adminKeys.seasons,
    // Newest first
    queryFn: async () =>
      (await fetchSeasons()).sort((a, b) =>
        b.start_date.localeCompare(a.start_date),
      ),
    ...listOptions,
  });

export const useAdminCompetitions = () =>
  useQuery({
    queryKey: adminKeys.competitions,
    queryFn: async () =>
      (await listCompetitions()).competitions.sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    ...listOptions,
  });

// An event as the admin sees it: the base event, plus its extended details
// if it has them. Events made by an import have none until they're added.
export interface AdminEvent {
  id: string; // The base event's id
  name: string;
  start_date: string;
  end_date: string;
  description?: string;
  picture?: string;
  season?: { id: string; name: string };
  winner?: { id: string; name: string };
  custom: CustomEvent | null;
}

// Every page of public events (the API caps a page at 100)
async function fetchEveryPublicEvent(): Promise<PublicEvent[]> {
  const events: PublicEvent[] = [];
  for (let page = 1; ; page++) {
    const response = await fetchPublicEvents({
      page,
      page_size: 100,
      sort: "start_date",
      order: "desc",
    });
    events.push(...response.results);
    if (page >= response.total_pages) return events;
  }
}

async function fetchAdminEvents(): Promise<AdminEvent[]> {
  const [publicEvents, { custom_events }] = await Promise.all([
    fetchEveryPublicEvent(),
    fetchAdminCustomEvents(),
  ]);
  const customByEvent = new Map(custom_events.map((ce) => [ce.event.id, ce]));
  const byId = new Map<string, AdminEvent>();

  publicEvents.forEach((event) => {
    byId.set(event.id, {
      id: event.id,
      name: event.name,
      start_date: event.start_date,
      end_date: event.end_date,
      description: event.description,
      picture: event.picture,
      season: event.season,
      winner: event.winner,
      custom: customByEvent.get(event.id) ?? null,
    });
  });
  // Private custom events may be missing from the public list
  custom_events.forEach((ce) => {
    if (byId.has(ce.event.id)) return;
    byId.set(ce.event.id, {
      id: ce.event.id,
      name: ce.event.name,
      start_date: ce.event.start_date,
      end_date: ce.event.end_date,
      description: ce.event.description,
      picture: ce.event.picture,
      winner: ce.event.winner,
      custom: ce,
    });
  });

  return [...byId.values()].sort((a, b) =>
    b.start_date.localeCompare(a.start_date),
  );
}

export const useAdminEvents = () =>
  useQuery({
    queryKey: adminKeys.events,
    queryFn: fetchAdminEvents,
    ...listOptions,
  });

// Refetch the given admin lists, and anything the public pages cached, after
// a change. Resolves once the admin lists are fresh, so a form can drop its
// draft without flashing the old values.
export function useRefresh() {
  const queryClient = useQueryClient();
  return async (...keys: AdminDataKey[]) => {
    queryClient.invalidateQueries({ queryKey: ["public"] });
    await Promise.all(
      keys.map((key) =>
        queryClient.invalidateQueries({ queryKey: adminKeys[key] }),
      ),
    );
  };
}
