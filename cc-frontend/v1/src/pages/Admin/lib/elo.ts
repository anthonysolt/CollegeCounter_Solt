import type { Match } from "@/services/api";

// Completed with a winner, but its Elo was never applied
export const needsElo = (match: Match) =>
  match.status === "completed" && !!match.winner && !match.elo?.applied;
