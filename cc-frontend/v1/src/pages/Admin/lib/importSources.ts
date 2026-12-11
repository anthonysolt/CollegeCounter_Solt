import {
  fetchFaceitMatches,
  fetchLeagueSpotMatch,
  fetchLeagueSpotParticipants,
  fetchLeagueSpotRoundMatches,
  fetchLeagueSpotSeason,
  fetchLeagueSpotStage,
  fetchRegentsLeagueMatches,
  type ResolvedImportTeam,
  type Team,
} from "@/services/api";

// Fetching a competition's matches from its platform in the import's format,
// and the participant matcher's rules. Moved unchanged from the old
// ImportMatches page; the UI is in pages/Import.tsx.

export type ImportPlatform = "faceit" | "leaguespot" | "regentsleague";
export type ImportType = "league" | "event";
export type LeagueSpotIdType = "season" | "stage";

// Raw FACEIT, LeagueSpot and Regents League responses, which we don't have
// schemas for
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RawPayload = any;

// Function to convert LeagueSpot data to our schema format
function convertLeagueSpotDataToSchema(leagueSpotData: RawPayload): RawPayload {
  if (!leagueSpotData || !leagueSpotData.matches) {
    return { items: [] };
  }

  const convertedMatches = leagueSpotData.matches
    .map((match: RawPayload, index: number) => {
      // Extract team information from participants
      const teams = match.participants || [];
      const team1 = teams[0] || {};
      const team2 = teams[1] || {};

      // Extract round information for event imports
      const roundInfo = match._round_info || {};

      const team1Name = team1.name || "Unknown Team 1";
      const team2Name = team2.name || "Unknown Team 2";

      return {
        match_id: match.id,
        competition_id: match.leagueId || "",
        competition_name: leagueSpotData.season?.name || "Unknown Competition",
        region: "",
        status: getMatchStatus(match.currentState),
        scheduled_at: match.startTimeUtc,
        finished_at: match.currentState === 3 ? match.startTimeUtc : null, // Assuming state 3 is finished
        results: {
          winner:
            match.winner ||
            (match.currentState === 3
              ? teams[0]?.gameWins > teams[1]?.gameWins
                ? "faction1"
                : "faction2"
              : null),
          score: {
            faction1: team1.gameWins || 0,
            faction2: team2.gameWins || 0,
          },
        },
        teams: {
          faction1: {
            faction_id: team1.teamId || team1.id,
            name: team1Name,
            avatar: team1.avatarUrl || "",
            roster: convertPlayersToFaceitFormat(team1.users || []),
          },
          faction2: {
            faction_id: team2.teamId || team2.id,
            name: team2Name,
            avatar: team2.avatarUrl || "",
            roster: convertPlayersToFaceitFormat(team2.users || []),
          },
        },
        voting: null,
        maps: [],
        // Add round metadata for event bracket imports
        _event_match_metadata: roundInfo.id
          ? {
              round: roundInfo.sortOrder || 0,
              round_name: roundInfo.name || "",
              round_state: roundInfo.currentState || 0,
              best_of: roundInfo.bestOf || 1,
              // Calculate position within bracket based on match index within round
              // This will be refined by backend based on all matches in the round
              num_in_bracket: index + 1,
            }
          : null,
        // Add original LeagueSpot data for debugging
        _leaguespot_original: match,
      };
    })
    .filter((match: RawPayload) => {
      // Skip matches with unknown teams (TBD matches to be imported later)
      const team1Name = match.teams.faction1.name.toLowerCase();
      const team2Name = match.teams.faction2.name.toLowerCase();

      const unknownTeamNames = [
        "unknown team 1",
        "unknown team 2",
        "tbd",
        "bye",
      ];

      if (
        unknownTeamNames.includes(team1Name) ||
        unknownTeamNames.includes(team2Name)
      ) {
        console.log(
          `Skipping match ${match.match_id} with unknown/TBD teams: ${match.teams.faction1.name} vs ${match.teams.faction2.name}`,
        );
        return false;
      }

      return true;
    });

  return {
    items: convertedMatches,
    // Preserve original data structure for reference
    _leaguespot_raw: leagueSpotData,
  };
}

// Helper function to convert match state to status
function getMatchStatus(currentState: number): string {
  switch (currentState) {
    case 0:
      return "SCHEDULED";
    case 1:
      return "READY";
    case 2:
      return "ONGOING";
    case 3:
      return "FINISHED";
    case 4:
      return "ABORTED";
    case 5:
      return "CANCELLED";
    default:
      return "UNKNOWN";
  }
}

// Helper function to convert LeagueSpot users to Faceit roster format
function convertPlayersToFaceitFormat(users: RawPayload[]): RawPayload[] {
  return users
    .filter((user: RawPayload) => {
      // Skip coaches (teamRoleId: "6f4da22c-7fe5-4c78-8876-eec2c87d1096")
      return user.teamRoleId !== "6f4da22c-7fe5-4c78-8876-eec2c87d1096";
    })
    .map((user: RawPayload) => {
      // Determine if player is captain (teamRoleId: "5a1675f0-2fa9-482b-b187-434901734a42")
      const isCaptain =
        user.teamRoleId === "5a1675f0-2fa9-482b-b187-434901734a42";

      return {
        player_id: user.userId || user.id,
        nickname: user.gamerHandle || user.firstName || "Unknown Player",
        avatar: user.avatarUrl || "",
        membership: user.teamRoleId || "",
        game_player_id: user.gameHandle?.providerUserId || "",
        game_player_name:
          user.gamerHandle || user.firstName || "Unknown Player",
        game_skill_level: user.gameRanking?.numericValue || 0,
        faceit_url: "",
        // Add captain flag for easier identification
        is_captain: isCaptain,
        // Store original user data
        _leaguespot_original: user,
      };
    });
}

// Function to fetch all Playfly matches using LeagueSpot API
// This function reverse engineers the LeagueSpot API to import Playfly matches:
// For Season ID:
// 1. Get season info from seasonId to find currentStageId
// 2. Get stage info to find all rounds
// For Stage ID:
// 1. Get stage info directly
// 2. Find all rounds
// Then:
// 3. Get matches from each round
// 4. Get detailed match data and participants for each match
// 5. Return comprehensive match data for import
async function fetchPlayflyMatchesViaLeagueSpot(
  idValue: string,
  idType: "season" | "stage" = "season",
): Promise<RawPayload> {
  if (!idValue || idValue.trim() === "") {
    throw new Error(
      `${idType === "season" ? "Season" : "Stage"} ID is required`,
    );
  }

  try {
    let seasonData = null;
    let stageData = null;
    let stageId = "";

    if (idType === "season") {
      // Step 1: Get season info to get currentStageId
      console.log(`Fetching season data for: ${idValue}`);
      seasonData = await fetchLeagueSpotSeason(idValue);
      stageId = seasonData.currentStageId;

      if (!stageId) {
        throw new Error("No current stage found for this season");
      }

      // Step 2: Get stage info to get rounds
      console.log(`Fetching stage data for: ${stageId}`);
      stageData = await fetchLeagueSpotStage(stageId);
    } else {
      // Direct stage ID provided - fetch stage info directly
      stageId = idValue;
      console.log(`Fetching stage data directly for: ${stageId}`);
      stageData = await fetchLeagueSpotStage(stageId);

      // Optionally fetch season data if available
      if (stageData.seasonId) {
        try {
          seasonData = await fetchLeagueSpotSeason(stageData.seasonId);
        } catch (error) {
          console.warn("Could not fetch season data:", error);
        }
      }
    }

    const rounds = stageData.rounds || [];

    if (rounds.length === 0) {
      throw new Error("No rounds found for this stage");
    }

    console.log(`Found ${rounds.length} rounds in stage`);

    // Step 3: Get all matches from all rounds
    let allMatches: RawPayload[] = [];

    for (const round of rounds) {
      try {
        console.log(`Fetching matches for round: ${round.id} (${round.name})`);
        const roundMatches = await fetchLeagueSpotRoundMatches(round.id);

        // Attach round metadata to each match for later processing
        const matchesWithRoundInfo = roundMatches.map((match: RawPayload) => ({
          ...match,
          _round_info: {
            id: round.id,
            name: round.name,
            sortOrder: round.sortOrder,
            currentState: round.currentState,
            bestOf: round.bestOf,
          },
        }));

        allMatches = allMatches.concat(matchesWithRoundInfo);
        console.log(
          `Found ${roundMatches.length} matches in round ${round.name}`,
        );
      } catch (error) {
        console.warn(`Failed to fetch matches for round ${round.id}:`, error);
        // Continue with other rounds even if one fails
      }
    }

    console.log(`Total matches found: ${allMatches.length}`);

    // Step 4: Get detailed match data and participants for each match
    const detailedMatches = [];

    const matchesToProcess = Math.min(allMatches.length);

    for (let i = 0; i < matchesToProcess; i++) {
      const match = allMatches[i];
      try {
        console.log(
          `Fetching details for match ${i + 1}/${allMatches.length}: ${match.id}`,
        );

        // Get detailed match data
        const matchDetails = await fetchLeagueSpotMatch(match.id);

        // Get participants data
        const participants = await fetchLeagueSpotParticipants(match.id);

        // Combine the data, preserving round metadata
        detailedMatches.push({
          ...matchDetails,
          participants: participants,
          // Keep round info for backend processing
          _round_info: match._round_info,
          // Keep original match data as backup
          originalMatch: match,
        });
      } catch (error) {
        console.warn(`Failed to fetch details for match ${match.id}:`, error);
        // Add the basic match data even if details fail
        detailedMatches.push({
          ...match,
          participants: [],
          error: `Failed to fetch detailed data: ${error}`,
        });
      }
    }

    console.log(`Successfully processed ${detailedMatches.length} matches`);

    const rawLeagueSpotData = {
      season: seasonData,
      stage: stageData,
      matches: detailedMatches,
      totalMatches: detailedMatches.length,
    };

    // Convert LeagueSpot data to our schema format (compatible with Faceit import flow)
    const convertedData = convertLeagueSpotDataToSchema(rawLeagueSpotData);

    console.log(
      `Converted to schema format with ${convertedData.items.length} matches`,
    );

    return convertedData;
  } catch (error) {
    console.error("Error fetching Playfly matches via LeagueSpot:", error);
    throw error;
  }
}

// Roster overlap at which a suggestion is pre-selected instead of "create new"
export const AUTO_SELECT_MIN_OVERLAP = 2;

// Existing team picked for each unmatched platform team, by team key. null is
// an explicit "create new team"; a missing key hasn't been looked at yet.
export type MatcherChoices = Record<string, string | null>;

// Several platform teams that would import as one team
export interface MergeGroup {
  id: string; // Changes when the teams in the group change, so it's reconfirmed
  label: string; // What they'd import as
  teams: ResolvedImportTeam[];
}

export function suggestionReason(
  suggestion: ResolvedImportTeam["suggestions"][number],
  rosterSize: number,
) {
  if (suggestion.roster_overlap > 0) {
    return `${suggestion.roster_overlap}/${rosterSize} players already on this team`;
  }
  return `Name ${Math.round(suggestion.name_score * 100)}% similar`;
}

// Teams the platform gives no ID for can't be linked before import
export function isLinkable(team: ResolvedImportTeam) {
  return !team.key.startsWith("name:");
}

// The import fails on an ambiguous team unless an existing team is picked
export function blocksImport(team: ResolvedImportTeam, choices: MatcherChoices) {
  return team.ambiguous && (!isLinkable(team) || !choices[team.key]);
}

// The existing team id a platform team will import as, if any
export function targetTeamId(team: ResolvedImportTeam, choices: MatcherChoices) {
  if (team.match) return team.match.team.id;
  return isLinkable(team) ? choices[team.key] || undefined : undefined;
}

// Platform teams that would import as the same team: picked or matched to the
// same existing team, or created new under the same name (the import matches
// the second to the first by name)
export function findMergeGroups(
  teams: ResolvedImportTeam[],
  choices: MatcherChoices,
  allTeams: Team[],
): MergeGroup[] {
  const groups = new Map<
    string,
    { label: string; teams: ResolvedImportTeam[] }
  >();
  teams.forEach((team) => {
    if (blocksImport(team, choices)) return;
    const teamId = targetTeamId(team, choices);
    let target: string;
    let label: string;
    if (teamId) {
      const existing =
        team.match?.team ??
        allTeams.find((t) => t.id === teamId) ??
        team.suggestions.find((s) => s.team.id === teamId)?.team;
      target = `team:${teamId}`;
      label = existing
        ? `${existing.name} (${existing.elo} Elo)`
        : "the same team";
    } else {
      target = `new:${team.name}`;
      label = `one new team named "${team.name}"`;
    }
    const group = groups.get(target) ?? { label, teams: [] };
    group.teams.push(team);
    groups.set(target, group);
  });

  return Array.from(groups.entries())
    .filter(([, group]) => group.teams.length > 1)
    .map(([target, group]) => ({
      id: `${target}|${group.teams
        .map((t) => t.key)
        .sort()
        .join(",")}`,
      label: group.label,
      teams: group.teams,
    }));
}

// Turn matcher choices into the import's participant_matches
export function participantMatchesFromChoices(
  choices: MatcherChoices,
  platform: string,
): Record<string, string> {
  const matches: Record<string, string> = {};
  Object.entries(choices).forEach(([key, teamId]) => {
    if (teamId && !key.startsWith("name:")) {
      matches[`platform:${platform}:id:${key}`] = teamId;
    }
  });
  return matches;
}

// LeagueSpot events can be imported by season or stage; leagues always by season
export function leagueSpotSourceIdType(
  importType: string,
  idType: string,
): "season" | "stage" {
  return importType === "event" && idType === "stage" ? "stage" : "season";
}

// Fetch a competition's matches from its platform, in the import's format
export async function fetchImportData(
  platform: string,
  sourceId: string,
  leagueSpotIdType: "season" | "stage",
) {
  if (platform === "regentsleague") {
    return fetchRegentsLeagueMatches(sourceId);
  }
  if (platform === "leaguespot") {
    // LeagueSpot filtering is already done in convertLeagueSpotDataToSchema
    return fetchPlayflyMatchesViaLeagueSpot(sourceId, leagueSpotIdType);
  }

  const data = await fetchFaceitMatches(sourceId);
  // Skip matches whose teams aren't decided yet
  if (data && data.items) {
    data.items = data.items.filter((match: RawPayload) => {
      const teamNames = Object.values(match.teams || {}).map(
        (team: RawPayload) => (team.name || "").toLowerCase(),
      );
      return !teamNames.some((name) =>
        ["unknown team 1", "unknown team 2", "tbd", "bye"].includes(name),
      );
    });
  }
  return data;
}
