import { useState } from "react";
import { Plus } from "lucide-react";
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
import { createEvent, createSeason } from "@/services/api";
import { Field } from "./ui";
import { useAdminSeasons, useRefresh } from "../lib/queries";
import { useToast } from "../lib/feedback";
import { apiError } from "../lib/format";

export function NewSeasonButton({
  onCreated,
  iconOnly = true,
}: {
  onCreated?: (id: string) => void;
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", start: "", end: "" });
  const [saving, setSaving] = useState(false);
  const refresh = useRefresh();
  const toast = useToast();
  const { data: seasons = [] } = useAdminSeasons();

  const create = async () => {
    setSaving(true);
    try {
      const season = await createSeason(form.name.trim(), form.start, form.end);
      await refresh("seasons");
      onCreated?.(season.id);
      toast.success(`Created season ${season.name}`);
      setOpen(false);
      setForm({ name: "", start: "", end: "" });
    } catch (err) {
      toast.error("Couldn't create the season", apiError(err, "Try again."));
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
        title="New season"
      >
        <Plus />
        {!iconOnly && "New season"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              create();
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>New season</DialogTitle>
              <DialogDescription>
                {seasons[0] && `The latest is ${seasons[0].name}. `}Rankings and
                the site's current season are grouped by season.
              </DialogDescription>
            </DialogHeader>
            <Field label="Name">
              <Input
                autoFocus
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. 2026-2027"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts">
                <Input
                  type="date"
                  required
                  value={form.start}
                  onChange={(e) => setForm({ ...form, start: e.target.value })}
                />
              </Field>
              <Field label="Ends">
                <Input
                  type="date"
                  required
                  value={form.end}
                  onChange={(e) => setForm({ ...form, end: e.target.value })}
                />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Spinner />} Create season
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function NewEventButton({
  seasonId,
  onCreated,
  iconOnly = true,
}: {
  seasonId: string;
  onCreated: (id: string) => void;
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", start: "", end: "" });
  const [saving, setSaving] = useState(false);
  const refresh = useRefresh();
  const toast = useToast();

  const create = async () => {
    setSaving(true);
    try {
      const event = await createEvent({
        name: form.name.trim(),
        start_date: form.start,
        end_date: form.end,
        season_id: seasonId || undefined,
      });
      await refresh("events");
      onCreated(event.id);
      toast.success(`Created event ${event.name}`, "Add its page details from Events.");
      setOpen(false);
      setForm({ name: "", start: "", end: "" });
    } catch (err) {
      toast.error("Couldn't create the event", apiError(err, "Try again."));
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
        title="New event"
      >
        <Plus />
        {!iconOnly && "New event"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              create();
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>New event</DialogTitle>
              <DialogDescription>
                In the season picked for this import. Links, prizes and the
                rest can be added on the Events page.
              </DialogDescription>
            </DialogHeader>
            <Field label="Name">
              <Input
                autoFocus
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts">
                <Input
                  type="date"
                  required
                  value={form.start}
                  onChange={(e) => setForm({ ...form, start: e.target.value })}
                />
              </Field>
              <Field label="Ends">
                <Input
                  type="date"
                  required
                  value={form.end}
                  onChange={(e) => setForm({ ...form, end: e.target.value })}
                />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Spinner />} Create event
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
