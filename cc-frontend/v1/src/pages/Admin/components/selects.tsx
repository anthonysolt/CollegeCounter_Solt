import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import SearchSelect from "@/components/SearchSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createCompetition, type Competition } from "@/services/api";
import {
  useAdminCompetitions,
  useAdminEvents,
  useAdminSeasons,
  useAdminTeams,
  useRefresh,
} from "../lib/queries";
import { apiError, formatDate } from "../lib/format";
import { useToast } from "../lib/feedback";

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  // Offer "none" as a choice (cleared value is "")
  allowNone?: boolean;
  disabled?: boolean;
  // Ids that can't be picked, e.g. the other team in a match
  exclude?: string[];
}

export function TeamSelect({
  value,
  onChange,
  placeholder = "Select a team",
  allowNone,
  disabled,
  exclude = [],
}: SelectProps) {
  const { data: teams = [], isLoading } = useAdminTeams();
  const excluded = exclude.join(",");
  const options = useMemo(
    () =>
      [...teams]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((team) => ({
          value: team.id,
          label: team.school_name
            ? `${team.name} (${team.school_name})`
            : team.name,
          disabled: excluded.split(",").includes(team.id),
        })),
    [teams, excluded],
  );
  return (
    <SearchSelect
      options={options}
      value={value}
      onValueChange={onChange}
      placeholder={isLoading ? "Loading teams..." : placeholder}
      searchPlaceholder="Search teams..."
      emptyText="No teams found"
      allowClear={allowNone}
      clearText="No team"
      disabled={disabled}
    />
  );
}

export function SeasonSelect({
  value,
  onChange,
  placeholder = "No season",
  allowNone = true,
  disabled,
}: SelectProps) {
  const { data: seasons = [] } = useAdminSeasons();
  const options = useMemo(
    () => seasons.map((s) => ({ value: s.id, label: s.name })),
    [seasons],
  );
  return (
    <SearchSelect
      options={options}
      value={value}
      onValueChange={onChange}
      placeholder={placeholder}
      searchPlaceholder="Search seasons..."
      allowClear={allowNone}
      clearText="No season"
      disabled={disabled}
    />
  );
}

export function CompetitionSelect({
  value,
  onChange,
  placeholder = "No competition",
  allowNone = true,
  disabled,
  allowCreate = true,
}: SelectProps & { allowCreate?: boolean }) {
  const { data: competitions = [] } = useAdminCompetitions();
  const options = useMemo(
    () =>
      competitions.map((c) => ({
        value: c.id,
        label: c.seasons.length
          ? `${c.name} · ${c.seasons.map((s) => s.name).join(", ")}`
          : c.name,
      })),
    [competitions],
  );
  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        <SearchSelect
          options={options}
          value={value}
          onValueChange={onChange}
          placeholder={placeholder}
          searchPlaceholder="Search competitions..."
          allowClear={allowNone}
          clearText="No competition"
          disabled={disabled}
        />
      </div>
      {allowCreate && !disabled && (
        <NewCompetitionButton onCreated={(c) => onChange(c.id)} iconOnly />
      )}
    </div>
  );
}

export function EventSelect({
  value,
  onChange,
  placeholder = "Select an event",
  allowNone,
  disabled,
}: SelectProps) {
  const { data: events = [], isLoading } = useAdminEvents();
  const options = useMemo(
    () =>
      events.map((e) => ({
        value: e.id,
        label: `${e.name} (${formatDate(e.start_date)})`,
      })),
    [events],
  );
  return (
    <SearchSelect
      options={options}
      value={value}
      onValueChange={onChange}
      placeholder={isLoading ? "Loading events..." : placeholder}
      searchPlaceholder="Search events..."
      allowClear={allowNone}
      clearText="No event"
      disabled={disabled}
    />
  );
}

export function NewCompetitionButton({
  onCreated,
  iconOnly,
}: {
  onCreated?: (competition: Competition) => void;
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const refresh = useRefresh();
  const toast = useToast();

  const create = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const { competition } = await createCompetition({ name: name.trim() });
      await refresh("competitions");
      toast.success(`Created competition "${competition.name}"`);
      onCreated?.(competition);
      setOpen(false);
      setName("");
    } catch (err) {
      toast.error("Couldn't create competition", apiError(err, "Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={iconOnly ? "icon" : "default"}
        onClick={() => setOpen(true)}
        title="New competition"
      >
        <Plus />
        {!iconOnly && "New competition"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              // Inside another form (a match editor), so don't submit that one
              e.stopPropagation();
              create();
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>New competition</DialogTitle>
              <DialogDescription>
                A league or tournament that matches belong to. Its seasons come
                from the matches added to it.
              </DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. NECC Spring 2026"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !name.trim()}>
                {saving && <Spinner />} Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
