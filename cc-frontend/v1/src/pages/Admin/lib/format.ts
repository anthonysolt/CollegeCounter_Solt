import { formatDistanceToNow } from "date-fns";

export type MatchStatus = "scheduled" | "in_progress" | "completed" | "cancelled";
export type MatchPlatform = "faceit" | "playfly" | "regentsleague" | "other";

export const MATCH_STATUSES: { value: MatchStatus; label: string }[] = [
  { value: "scheduled", label: "Scheduled" },
  { value: "in_progress", label: "Live" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const MATCH_PLATFORMS: { value: MatchPlatform; label: string }[] = [
  { value: "faceit", label: "Faceit" },
  { value: "playfly", label: "Playfly" },
  { value: "regentsleague", label: "Regents League" },
  { value: "other", label: "Other" },
];

// Labels for platforms as the sync and import report them, which include
// "leaguespot" alongside the match platforms
export const PLATFORM_LABELS: Record<string, string> = {
  faceit: "Faceit",
  playfly: "Playfly",
  leaguespot: "LeagueSpot",
  regentsleague: "Regents League",
  other: "Other",
};

export const statusLabel = (status: string) =>
  MATCH_STATUSES.find((s) => s.value === status)?.label ?? status;

export const platformLabel = (platform: string) =>
  PLATFORM_LABELS[platform] ?? platform;

// "YYYY-MM-DDTHH:mm" in local time, for a datetime-local input
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// A datetime-local input's value (local time) as an ISO string, or null
export function fromLocalInput(local: string): string | null {
  if (!local) return null;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "No date";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "No date";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ago(iso: string | null | undefined): string {
  return iso ? formatDistanceToNow(new Date(iso), { addSuffix: true }) : "never";
}

// The backend's error message from a failed API call if it sent one,
// otherwise the fallback (with the underlying error's message, if any)
export function apiError(err: unknown, fallback: string): string {
  const response = (err as { response?: { data?: { error?: string } } })
    ?.response;
  if (response?.data?.error) return response.data.error;
  return err instanceof Error && err.message
    ? `${fallback} (${err.message})`
    : fallback;
}

export const plural = (count: number, word: string, many = `${word}s`) =>
  `${count} ${count === 1 ? word : many}`;
