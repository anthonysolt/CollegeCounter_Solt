import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type UseQueryOptions,
} from "@tanstack/react-query";
import {
  fetchPublicTeams,
  fetchPublicPlayers,
  fetchPublicMatches,
  fetchPublicCompetitions,
  fetchPublicLeagueStandings,
  fetchPublicStandingsPage,
  fetchPublicSeasons,
  fetchPublicRankings,
  fetchPublicRankingItems,
  fetchPublicEvents,
  fetchPublicEvent,
  fetchPublicSearch,
  fetchAdminTeams,
  fetchAdminPlayers,
  fetchAdminMatches,
  fetchPublicTeamRanking,
  fetchPublicTeamRankingHistory,
  fetchAdminCustomEvents,
  fetchAdminCustomEvent,
} from "@/services/api";
import type {
  PaginatedResponse,
  PublicMatch,
  TeamQueryParams,
  PlayerQueryParams,
  MatchQueryParams,
  CompetitionQueryParams,
  SeasonQueryParams,
  RankingQueryParams,
  RankingItemQueryParams,
  EventQueryParams,
  PublicTeamRankingRequest,
  PublicSearchQueryParams,
} from "@/services/api";

// API HOOKS

const DEFAULT_STALE_TIME = 1000 * 60 * 5;

// Options callers may override. Typed so a misspelled or removed option (such
// as v4's keepPreviousData) is a compile error instead of silently ignored.
// A hook that needs an id ANDs `enabled` with that check, so a caller can turn
// the query off but can't force it on without its required inputs
type QueryOptions<Fetch extends (...args: never[]) => Promise<unknown>> = Pick<
  UseQueryOptions<Awaited<ReturnType<Fetch>>>,
  "staleTime" | "refetchInterval" | "retry" | "placeholderData"
> & { enabled?: boolean };

export function usePublicTeams(
  params: TeamQueryParams = {},
  options: QueryOptions<typeof fetchPublicTeams> = {},
) {
  return useQuery({
    queryKey: ["public", "teams", params],
    queryFn: () => fetchPublicTeams(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function usePublicPlayers(
  params: PlayerQueryParams = {},
  options: QueryOptions<typeof fetchPublicPlayers> = {},
) {
  return useQuery({
    queryKey: ["public", "players", params],
    queryFn: () => fetchPublicPlayers(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function usePublicMatches(
  params: MatchQueryParams = {},
  options: QueryOptions<typeof fetchPublicMatches> = {},
) {
  return useQuery({
    queryKey: ["public", "matches", params],
    queryFn: () => fetchPublicMatches(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

// The page after this one for an infinite query, or undefined on the last
const nextPage = (lastPage: PaginatedResponse<unknown>) =>
  lastPage.current_page < lastPage.total_pages
    ? lastPage.current_page + 1
    : undefined;

// The infinite hooks below page through a list for infinite scroll; previous
// results stay visible while a new filter set loads

export function useInfinitePublicMatches(
  params: Omit<MatchQueryParams, "page"> = {},
) {
  return useInfiniteQuery({
    queryKey: ["public", "matches", "infinite", params],
    queryFn: ({ pageParam }) =>
      fetchPublicMatches({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    placeholderData: keepPreviousData,
    staleTime: DEFAULT_STALE_TIME,
  });
}

export function useInfinitePublicTeams(
  params: Omit<TeamQueryParams, "page"> = {},
  options: { enabled?: boolean } = {},
) {
  return useInfiniteQuery({
    queryKey: ["public", "teams", "infinite", params],
    queryFn: ({ pageParam }) =>
      fetchPublicTeams({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    placeholderData: keepPreviousData,
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useInfinitePublicPlayers(
  params: Omit<PlayerQueryParams, "page"> = {},
) {
  return useInfiniteQuery({
    queryKey: ["public", "players", "infinite", params],
    queryFn: ({ pageParam }) =>
      fetchPublicPlayers({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    placeholderData: keepPreviousData,
    staleTime: DEFAULT_STALE_TIME,
  });
}

export function useInfinitePublicRankingItems(
  params: Omit<RankingItemQueryParams, "page">,
  options: { enabled?: boolean } = {},
) {
  return useInfiniteQuery({
    queryKey: ["public", "ranking-items", "infinite", params],
    queryFn: ({ pageParam }) =>
      fetchPublicRankingItems({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    placeholderData: keepPreviousData,
    staleTime: DEFAULT_STALE_TIME,
    enabled: !!params.ranking_id && options.enabled !== false,
  });
}

// Fetches every page of results (the API caps page_size at 100). Only use it
// for bounded queries, such as a date window
export function useAllPublicMatches(
  params: Omit<MatchQueryParams, "page" | "page_size"> = {},
) {
  return useQuery({
    queryKey: ["public", "matches", "all", params],
    queryFn: async () => {
      const page_size = 100;
      const first = await fetchPublicMatches({ ...params, page: 1, page_size });
      const rest = await Promise.all(
        Array.from({ length: Math.max(first.total_pages - 1, 0) }, (_, i) =>
          fetchPublicMatches({ ...params, page: i + 2, page_size }),
        ),
      );
      return [first, ...rest].flatMap((page) => page.results);
    },
    staleTime: DEFAULT_STALE_TIME,
  });
}

export function usePublicCompetitions(
  params: CompetitionQueryParams = {},
  options: QueryOptions<typeof fetchPublicCompetitions> = {},
) {
  return useQuery({
    queryKey: ["public", "competitions", params],
    queryFn: () => fetchPublicCompetitions(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useLeagueStandings(
  seasonId: string | undefined,
  competitionName: string | undefined,
  options: QueryOptions<typeof fetchPublicLeagueStandings> = {},
) {
  return useQuery({
    queryKey: ["public", "league-standings", seasonId, competitionName],
    queryFn: () =>
      fetchPublicLeagueStandings({
        season_id: seasonId!,
        competition_name: competitionName!,
      }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!seasonId && !!competitionName && options.enabled !== false,
  });
}

export function usePublicStandingsPage(
  league: string,
  seasonId: string | undefined,
  options: QueryOptions<typeof fetchPublicStandingsPage> = {},
) {
  return useQuery({
    queryKey: ["public", "standings-page", league, seasonId],
    queryFn: () => fetchPublicStandingsPage({ league, season_id: seasonId! }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!seasonId && options.enabled !== false,
  });
}

export function usePublicSeasons(
  params: SeasonQueryParams = {},
  options: QueryOptions<typeof fetchPublicSeasons> = {},
) {
  return useQuery({
    queryKey: ["public", "seasons", params],
    queryFn: () => fetchPublicSeasons(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function usePublicRankings(
  params: RankingQueryParams = {},
  options: QueryOptions<typeof fetchPublicRankings> = {},
) {
  return useQuery({
    queryKey: ["public", "rankings", params],
    queryFn: () => fetchPublicRankings(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function usePublicRankingItems(
  params: RankingItemQueryParams,
  options: QueryOptions<typeof fetchPublicRankingItems> = {},
) {
  return useQuery({
    queryKey: ["public", "ranking-items", params],
    queryFn: () => fetchPublicRankingItems(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!params.ranking_id && options.enabled !== false, // Only fetch if ranking_id is provided
  });
}
// end of full-featured API hooks

// hooks for common queries
export function useCurrentSeason(
  options: QueryOptions<typeof fetchPublicSeasons> = {},
) {
  return useQuery({
    queryKey: ["public", "seasons", "current"],
    queryFn: () => fetchPublicSeasons({ current: true, page_size: 1 }),
    staleTime: DEFAULT_STALE_TIME,
    select: (data) => data.results[0] || null,
    ...options,
  });
}

export function useTeamDetails(
  teamId: string | undefined,
  options: QueryOptions<typeof fetchPublicTeams> = {},
) {
  return useQuery({
    queryKey: ["public", "teams", teamId],
    queryFn: () => fetchPublicTeams({ id: teamId }),
    staleTime: DEFAULT_STALE_TIME,
    select: (data) => data.results[0] || null,
    ...options,
    enabled: !!teamId && options.enabled !== false,
  });
}

export function usePlayerDetails(
  playerId: string | undefined,
  options: QueryOptions<typeof fetchPublicPlayers> = {},
) {
  return useQuery({
    queryKey: ["public", "players", playerId],
    queryFn: () => fetchPublicPlayers({ id: playerId }),
    staleTime: DEFAULT_STALE_TIME,
    select: (data) => data.results[0] || null,
    ...options,
    enabled: !!playerId && options.enabled !== false,
  });
}

export function useTeamMatches(
  teamId: string | undefined,
  options: QueryOptions<typeof fetchPublicMatches> = {},
) {
  return useQuery({
    queryKey: ["public", "matches", "team", teamId],
    queryFn: () =>
      fetchPublicMatches({ team_id: teamId, sort: "date", order: "desc" }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!teamId && options.enabled !== false,
  });
}

// Completed matches for a team, newest first (backend caps page_size at 100)
export function useTeamMatchHistory(
  teamId: string | undefined,
  options: QueryOptions<typeof fetchPublicMatches> = {},
) {
  return useQuery({
    queryKey: ["public", "matches", "team", teamId, "history"],
    queryFn: () =>
      fetchPublicMatches({
        team_id: teamId,
        status: "completed",
        sort: "date",
        order: "desc",
        page_size: 100,
      }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!teamId && options.enabled !== false,
  });
}

export function useTeamPlayers(
  teamId: string | undefined,
  options: QueryOptions<typeof fetchPublicPlayers> = {},
) {
  return useQuery({
    queryKey: ["public", "players", "team", teamId],
    queryFn: () => fetchPublicPlayers({ team_id: teamId, visible: true }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!teamId && options.enabled !== false,
  });
}

export function useRecentMatches(
  limit = 5,
  options: QueryOptions<typeof fetchPublicMatches> = {},
) {
  return useQuery({
    queryKey: ["public", "matches", "recent", limit],
    queryFn: () =>
      fetchPublicMatches({
        sort: "date",
        order: "desc",
        page_size: limit,
        status: "completed",
      }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useUpcomingMatches(
  limit = 5,
  options: QueryOptions<typeof fetchPublicMatches> = {},
) {
  return useQuery({
    queryKey: ["public", "matches", "upcoming", limit],
    queryFn: () =>
      fetchPublicMatches({
        sort: "date",
        order: "asc",
        page_size: limit,
        status: "scheduled",
      }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

// Admin Hooks
export function useAdminTeams(
  options: QueryOptions<typeof fetchAdminTeams> = {},
) {
  return useQuery({
    queryKey: ["admin", "teams"],
    queryFn: () => fetchAdminTeams(),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useAdminPlayers(
  options: QueryOptions<typeof fetchAdminPlayers> = {},
) {
  return useQuery({
    queryKey: ["admin", "players"],
    queryFn: () => fetchAdminPlayers(),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useAdminMatches(
  options: QueryOptions<typeof fetchAdminMatches> = {},
) {
  return useQuery({
    queryKey: ["admin", "matches"],
    queryFn: () => fetchAdminMatches(),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

// Legacy compatibility
export const useTeams = useAdminTeams;

export function useTeamRanking(
  params: PublicTeamRankingRequest,
  options: QueryOptions<typeof fetchPublicTeamRanking> = {},
) {
  return useQuery({
    queryKey: ["public", "team-ranking", params],
    queryFn: () => fetchPublicTeamRanking(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useTeamRankingHistory(
  teamId: string | undefined,
  seasonId: string | undefined,
  options: QueryOptions<typeof fetchPublicTeamRankingHistory> = {},
) {
  return useQuery({
    queryKey: ["public", "rankings", "team-history", teamId, seasonId],
    queryFn: () =>
      fetchPublicTeamRankingHistory({ team_id: teamId!, season_id: seasonId }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!teamId && !!seasonId && options.enabled !== false,
  });
}

// Public Events Hooks

export function usePublicEvents(
  params: EventQueryParams = {},
  options: QueryOptions<typeof fetchPublicEvents> = {},
) {
  return useQuery({
    queryKey: ["public", "events", params],
    queryFn: () => fetchPublicEvents(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

// Pages through events for infinite scroll
export function useInfinitePublicEvents(
  params: Omit<EventQueryParams, "page"> = {},
) {
  return useInfiniteQuery({
    queryKey: ["public", "events", "infinite", params],
    queryFn: ({ pageParam }) =>
      fetchPublicEvents({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.current_page < lastPage.total_pages
        ? lastPage.current_page + 1
        : undefined,
    staleTime: DEFAULT_STALE_TIME,
  });
}

export function usePublicEvent(
  id: string,
  options: QueryOptions<typeof fetchPublicEvent> = {},
) {
  return useQuery({
    queryKey: ["public", "events", id],
    queryFn: () => fetchPublicEvent(id),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!id && options.enabled !== false,
  });
}

export function usePublicSearch(
  params: PublicSearchQueryParams,
  options: QueryOptions<typeof fetchPublicSearch> = {},
) {
  return useQuery({
    queryKey: ["public", "search", params],
    queryFn: () => fetchPublicSearch(params),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!params.q?.trim() && options.enabled !== false,
  });
}

export function useFeaturedEvents(
  options: QueryOptions<typeof fetchPublicEvents> = {},
) {
  return useQuery({
    queryKey: ["public", "events", "featured"],
    queryFn: () =>
      fetchPublicEvents({ featured: true, sort: "start_date", order: "desc" }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useUpcomingEvents(
  limit = 5,
  options: QueryOptions<typeof fetchPublicEvents> = {},
) {
  return useQuery({
    queryKey: ["public", "events", "upcoming", limit],
    queryFn: () =>
      fetchPublicEvents({
        sort: "start_date",
        order: "asc",
        page_size: limit,
      }),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

// Admin Custom Events Hooks

export function useAdminCustomEvents(
  options: QueryOptions<typeof fetchAdminCustomEvents> = {},
) {
  return useQuery({
    queryKey: ["admin", "custom-events"],
    queryFn: () => fetchAdminCustomEvents(),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
  });
}

export function useAdminCustomEvent(
  id: string,
  options: QueryOptions<typeof fetchAdminCustomEvent> = {},
) {
  return useQuery({
    queryKey: ["admin", "custom-events", id],
    queryFn: () => fetchAdminCustomEvent(id),
    staleTime: DEFAULT_STALE_TIME,
    ...options,
    enabled: !!id && options.enabled !== false,
  });
}

// Uses the given matches when provided, otherwise fetches the team's history.
// Lets reusable match components work standalone or share a parent's fetch.
export function useMatchHistoryOrFetch(
  teamId: string,
  matches: PublicMatch[] | undefined,
) {
  const query = useTeamMatchHistory(matches ? undefined : teamId);
  return {
    matches: matches ?? query.data?.results,
    isLoading: !matches && query.isLoading,
    error: matches ? null : query.error,
  };
}
