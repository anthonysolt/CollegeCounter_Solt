import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  CalendarDays,
  ExternalLink,
  ImageUp,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Logo from "@/components/Logo";
import {
  createAdminCustomEvent,
  createEvent,
  deleteAdminCustomEvent,
  updateAdminCustomEvent,
  type CustomEventUpdateRequest,
} from "@/services/api";
import {
  pictureUploadError,
  uploadEventPicture,
} from "@/services/api-team-player-edit";
import imageCompression from "browser-image-compression";
import {
  Empty,
  Field,
  ListPanel,
  ListRow,
  Loading,
  LoadError,
  MasterDetail,
  PageHeader,
  Panel,
  Pill,
  SaveBar,
  Segmented,
} from "../components/ui";
import { SeasonSelect, TeamSelect } from "../components/selects";
import { MatchRowContent } from "./Matches";
import {
  useAdminEvents,
  useAdminMatches,
  useRefresh,
  type AdminEvent,
} from "../lib/queries";
import { useDraft } from "../lib/persist";
import { useUrlFilters } from "../lib/url";
import { useConfirm, useToast } from "../lib/feedback";
import {
  apiError,
  formatDate,
  fromLocalInput,
  plural,
  toLocalInput,
} from "../lib/format";

const FILTER_DEFAULTS = { q: "", show: "all" };

function eventPhase(event: AdminEvent) {
  const now = Date.now();
  if (new Date(event.start_date).getTime() > now) return "upcoming";
  if (new Date(event.end_date).getTime() >= now) return "live";
  return "past";
}

export default function EventsPage() {
  const { eventId } = useParams();
  const { data: events, isLoading, error, refetch } = useAdminEvents();
  const { search } = useUrlFilters(FILTER_DEFAULTS);

  let detail: React.ReactNode;
  if (eventId === "new") {
    detail = <EventEditor key="new" event={null} />;
  } else if (!eventId) {
    detail = (
      <Panel>
        <Empty icon={<CalendarDays />} title="Pick an event to edit">
          Imports create events; you can also{" "}
          <Link to="/admin/events/new" className="text-primary underline">
            create one by hand
          </Link>
          .
        </Empty>
      </Panel>
    );
  } else if (isLoading) {
    detail = <Loading label="Loading event..." />;
  } else {
    const event = events?.find((e) => e.id === eventId);
    detail = event ? (
      <EventEditor key={event.id} event={event} />
    ) : (
      <Panel>
        <Empty title="Event not found" />
      </Panel>
    );
  }

  return (
    <>
      <PageHeader
        title="Events"
        actions={
          <Button asChild>
            <Link to="/admin/events/new">
              <Plus /> New event
            </Link>
          </Button>
        }
      />
      {error ? (
        <LoadError
          message={apiError(error, "Couldn't load events.")}
          onRetry={refetch}
        />
      ) : (
        <MasterDetail
          showDetail={!!eventId}
          backTo={`/admin/events${search}`}
          list={<EventList events={events} loading={isLoading} />}
          detail={detail}
        />
      )}
    </>
  );
}

function EventList({
  events,
  loading,
}: {
  events?: AdminEvent[];
  loading: boolean;
}) {
  const { eventId } = useParams();
  const { filters, setFilter, search } = useUrlFilters(FILTER_DEFAULTS);

  const filtered = useMemo(() => {
    const query = filters.q.trim().toLowerCase();
    return (events ?? []).filter((e) => {
      if (query && !e.name.toLowerCase().includes(query)) return false;
      if (filters.show === "details") return !!e.custom;
      if (filters.show === "plain") return !e.custom;
      if (filters.show === "featured") return !!e.custom?.is_featured;
      if (filters.show === "trophy") return !!e.custom?.is_trophycase;
      if (filters.show === "nowinner")
        return eventPhase(e) === "past" && !e.winner;
      return true;
    });
  }, [events, filters.q, filters.show]);

  return (
    <ListPanel
      header={
        <>
          <div className="relative">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
            <Input
              value={filters.q}
              onChange={(e) => setFilter("q", e.target.value)}
              placeholder="Search events..."
              className="pl-8"
            />
          </div>
          <Select value={filters.show} onValueChange={(v) => setFilter("show", v)}>
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All events</SelectItem>
              <SelectItem value="details">With event page details</SelectItem>
              <SelectItem value="plain">Without details (from imports)</SelectItem>
              <SelectItem value="featured">Featured</SelectItem>
              <SelectItem value="trophy">Trophy case</SelectItem>
              <SelectItem value="nowinner">Finished, no winner set</SelectItem>
            </SelectContent>
          </Select>
        </>
      }
      footer={events && `${filtered.length} of ${events.length} events`}
    >
      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <Empty title="No events match" />
      ) : (
        filtered.map((event) => {
          const phase = eventPhase(event);
          return (
            <ListRow
              key={event.id}
              to={`/admin/events/${event.id}${search}`}
              active={event.id === eventId}
            >
              <div className="flex items-center gap-3">
                <Logo
                  src={event.picture}
                  type="team"
                  className="size-8 shrink-0 rounded"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium">{event.name}</span>
                    {event.custom?.is_featured && (
                      <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
                    )}
                    {event.custom?.is_trophycase && (
                      <Trophy className="size-3.5 shrink-0 text-amber-400" />
                    )}
                  </div>
                  <div className="text-muted-foreground flex items-center gap-1.5 truncate text-xs">
                    {phase === "live" && (
                      <span className="font-semibold text-red-400">Live</span>
                    )}
                    {formatDate(event.start_date)}
                    {event.winner && ` · Won by ${event.winner.name}`}
                    {!event.custom && " · No details"}
                    {event.custom && !event.custom.is_public && " · Private"}
                  </div>
                </div>
              </div>
            </ListRow>
          );
        })
      )}
    </ListPanel>
  );
}

interface EventForm {
  name: string;
  start_date: string;
  end_date: string;
  description: string;
  picture: string;
  season_id: string; // Only used when creating
  winner_id: string;
  bracket_link: string;
  stream_link: string;
  secondary_stream_link: string;
  discord_link: string;
  registration_link: string;
  rules_document: string;
  prize_pool: string;
  prize_currency: string;
  entry_fee: string;
  max_teams: string;
  format: string;
  game_mode: string;
  division: string;
  registration_deadline: string;
  twitter_hashtag: string;
  is_public: boolean;
  is_featured: boolean;
  is_trophycase: boolean;
  registration_open: boolean;
}

const EMPTY_EVENT: EventForm = {
  name: "",
  start_date: "",
  end_date: "",
  description: "",
  picture: "",
  season_id: "",
  winner_id: "",
  bracket_link: "",
  stream_link: "",
  secondary_stream_link: "",
  discord_link: "",
  registration_link: "",
  rules_document: "",
  prize_pool: "",
  prize_currency: "USD",
  entry_fee: "",
  max_teams: "",
  format: "",
  game_mode: "",
  division: "",
  registration_deadline: "",
  twitter_hashtag: "",
  is_public: true,
  is_featured: false,
  is_trophycase: false,
  registration_open: false,
};

// Prices come back as "0.00"-style strings; show none as empty
const money = (value?: string | null) =>
  value && Number(value) !== 0 ? String(Number(value)) : "";

function formFromEvent(event: AdminEvent): EventForm {
  const c = event.custom;
  return {
    ...EMPTY_EVENT,
    name: event.name,
    start_date: toLocalInput(event.start_date),
    end_date: toLocalInput(event.end_date),
    description: event.description ?? "",
    picture: event.picture ?? "",
    season_id: event.season?.id ?? "",
    winner_id: event.winner?.id ?? "",
    ...(c && {
      bracket_link: c.bracket_link ?? "",
      stream_link: c.stream_link ?? "",
      secondary_stream_link: c.secondary_stream_link ?? "",
      discord_link: c.discord_link ?? "",
      registration_link: c.registration_link ?? "",
      rules_document: c.rules_document ?? "",
      prize_pool: money(c.prize_pool),
      prize_currency: c.prize_currency || "USD",
      entry_fee: money(c.entry_fee),
      max_teams: c.max_teams ? String(c.max_teams) : "",
      format: c.format ?? "",
      game_mode: c.game_mode ?? "",
      division: c.division ?? "",
      registration_deadline: toLocalInput(c.registration_deadline),
      twitter_hashtag: c.twitter_hashtag ?? "",
      is_public: c.is_public,
      is_featured: c.is_featured,
      is_trophycase: c.is_trophycase,
      registration_open: c.registration_open,
    }),
  };
}

// The custom-event fields, with empty values as null so saving clears them
function detailsPayload(form: EventForm) {
  const text = (value: string) => value.trim() || null;
  const num = (value: string) => (value.trim() ? Number(value) : null);
  return {
    winner_id: form.winner_id || null,
    bracket_link: text(form.bracket_link),
    stream_link: text(form.stream_link),
    secondary_stream_link: text(form.secondary_stream_link),
    discord_link: text(form.discord_link),
    registration_link: text(form.registration_link),
    rules_document: text(form.rules_document),
    prize_pool: num(form.prize_pool),
    prize_currency: form.prize_currency || "USD",
    entry_fee: num(form.entry_fee),
    max_teams: num(form.max_teams),
    format: text(form.format),
    game_mode: text(form.game_mode),
    division: form.division || null,
    registration_deadline: fromLocalInput(form.registration_deadline),
    twitter_hashtag: text(form.twitter_hashtag.replace(/^#/, "")),
    is_public: form.is_public,
    is_featured: form.is_featured,
    is_trophycase: form.is_trophycase,
    registration_open: form.registration_open,
  };
}

function EventEditor({ event }: { event: AdminEvent | null }) {
  const navigate = useNavigate();
  const refresh = useRefresh();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: matches = [] } = useAdminMatches();

  const saved = useMemo(
    () => (event ? formFromEvent(event) : EMPTY_EVENT),
    [event],
  );
  const { value: form, field, dirty, discard } = useDraft(
    `event:${event?.id ?? "new"}`,
    saved,
  );
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<"details" | "delete" | "picture" | null>(
    null,
  );

  const custom = event?.custom ?? null;
  // Events from imports have no details record yet; most fields need one
  const canEditDetails = !event || !!custom;

  const eventMatches = useMemo(
    () =>
      event
        ? matches
            .filter((m) => m.event_match?.event.id === event.id)
            .sort(
              (a, b) =>
                a.event_match!.round - b.event_match!.round ||
                a.event_match!.num_in_bracket - b.event_match!.num_in_bracket,
            )
        : [],
    [matches, event],
  );

  const problems: string[] = [];
  if (!form.name.trim()) problems.push("Name the event.");
  if (!form.start_date || !form.end_date) problems.push("Set both dates.");
  else if (new Date(form.start_date) > new Date(form.end_date))
    problems.push("It ends before it starts.");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problems.length) {
      toast.error("Can't save yet", problems.join(" "));
      return;
    }
    setSaving(true);
    try {
      const base = {
        name: form.name.trim(),
        start_date: fromLocalInput(form.start_date)!,
        end_date: fromLocalInput(form.end_date)!,
        description: form.description,
        picture: form.picture.trim() || null,
      };
      if (event && custom) {
        await updateAdminCustomEvent(custom.id, {
          ...base,
          ...detailsPayload(form),
        } as unknown as CustomEventUpdateRequest);
        await refresh("events");
        discard();
        toast.success("Event saved");
      } else if (!event) {
        // Made through the plain endpoint first, as only it takes a season
        const created = await createEvent({
          ...base,
          picture: base.picture ?? undefined,
          season_id: form.season_id || undefined,
        });
        await createAdminCustomEvent({
          event_id: created.id,
          ...detailsPayload(form),
        } as unknown as Parameters<typeof createAdminCustomEvent>[0]);
        await refresh("events");
        discard();
        toast.success(`Created ${created.name}`);
        navigate(`/admin/events/${created.id}`);
      }
    } catch (err) {
      toast.error("Couldn't save the event", apiError(err, "Try again."));
    } finally {
      setSaving(false);
    }
  };

  const addDetails = async () => {
    if (!event) return;
    setBusy("details");
    try {
      await createAdminCustomEvent({
        event_id: event.id,
        is_public: true,
        is_featured: false,
        is_trophycase: false,
        registration_open: false,
      });
      await refresh("events");
      toast.success("Event page details added", "You can now edit every field.");
    } catch (err) {
      toast.error("Couldn't add details", apiError(err, "Try again."));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!event || !custom) return;
    const ok = await confirm({
      title: `Delete ${event.name}?`,
      description: `Deletes the event and its page details${eventMatches.length ? `. Its ${plural(eventMatches.length, "bracket match", "bracket matches")} stay, as plain matches without a round or bracket position` : ""}. This can't be undone.`,
      confirmLabel: "Delete event",
      destructive: true,
      requireText: eventMatches.length ? event.name : undefined,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      await deleteAdminCustomEvent(custom.id);
      discard();
      await refresh("events", "matches");
      toast.success("Event deleted");
      navigate("/admin/events");
    } catch (err) {
      toast.error("Couldn't delete the event", apiError(err, "Try again."));
      setBusy(null);
    }
  };

  // Uploads right away (the backend saves it on the event)
  const uploadPicture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file || !custom) return;
    setBusy("picture");
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: 0.5,
        maxWidthOrHeight: 512,
        useWebWorker: true,
        preserveExif: false,
      });
      const { picture_url } = await uploadEventPicture(
        custom.id,
        new File([compressed], file.name, { type: compressed.type }),
      );
      await refresh("events");
      field("picture")(picture_url);
      toast.success("Picture uploaded");
    } catch (err) {
      toast.error("Upload failed", pictureUploadError(err));
    } finally {
      setBusy(null);
      input.value = "";
    }
  };

  const url = (name: keyof EventForm, label: string) => (
    <Field label={label} htmlFor={`event-${name}`}>
      <Input
        id={`event-${name}`}
        type="url"
        value={form[name] as string}
        onChange={(e) => field(name)(e.target.value as never)}
        placeholder="https://..."
        disabled={!canEditDetails}
      />
    </Field>
  );

  return (
    <form onSubmit={save} className="bg-card rounded-xl border-2 p-4 pb-0">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-muted-foreground text-xs tracking-wide uppercase">
            {event ? "Event" : "New event"}
          </div>
          <h2 className="truncate text-2xl">{form.name || "Untitled event"}</h2>
        </div>
        {event && (
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to={`/events/${event.id}`} target="_blank">
                <ExternalLink /> Public page
              </Link>
            </Button>
            {custom && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={remove}
                disabled={busy !== null}
                className="text-red-400 hover:text-red-300"
              >
                {busy === "delete" ? <Spinner /> : <Trash2 />} Delete
              </Button>
            )}
          </div>
        )}
      </div>

      {event && !custom && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-500/50 p-3">
          <div className="text-sm">
            <div className="font-semibold">Made by an import</div>
            <div className="text-muted-foreground">
              Add page details to edit its name, dates, links, prizes and
              winner, and to feature it.
            </div>
          </div>
          <Button type="button" onClick={addDetails} disabled={busy !== null}>
            {busy === "details" ? <Spinner /> : <Sparkles />} Add details
          </Button>
        </div>
      )}

      <fieldset disabled={!canEditDetails} className="space-y-6">
        <Section title="Basics">
          <Field label="Name" htmlFor="event-name">
            <Input
              id="event-name"
              value={form.name}
              onChange={(e) => field("name")(e.target.value)}
            />
          </Field>
          <div className="grid gap-3 @md:grid-cols-2">
            <Field label="Starts" htmlFor="event-start">
              <Input
                id="event-start"
                type="datetime-local"
                value={form.start_date}
                onChange={(e) => field("start_date")(e.target.value)}
              />
            </Field>
            <Field label="Ends" htmlFor="event-end">
              <Input
                id="event-end"
                type="datetime-local"
                value={form.end_date}
                onChange={(e) => field("end_date")(e.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Season"
            hint={event ? "Set when the event was created; can't be changed here." : undefined}
          >
            {event ? (
              <Input value={event.season?.name ?? "No season"} disabled />
            ) : (
              <SeasonSelect value={form.season_id} onChange={field("season_id")} />
            )}
          </Field>
          <Field label="Description" htmlFor="event-description">
            <Textarea
              id="event-description"
              rows={3}
              value={form.description}
              onChange={(e) => field("description")(e.target.value)}
            />
          </Field>
          <Field
            label="Picture"
            hint={!event ? "Upload a file after creating the event." : undefined}
          >
            <div className="flex items-center gap-3">
              <Logo
                src={form.picture || undefined}
                type="team"
                className="size-12 shrink-0 rounded-lg border-2"
              />
              <Input
                type="url"
                value={form.picture}
                onChange={(e) => field("picture")(e.target.value)}
                placeholder="https://..."
              />
              {custom && (
                <Button type="button" variant="outline" asChild>
                  <label className="cursor-pointer">
                    {busy === "picture" ? <Spinner /> : <ImageUp />} Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={uploadPicture}
                    />
                  </label>
                </Button>
              )}
            </div>
          </Field>
          <Field label="Winner">
            <TeamSelect
              value={form.winner_id}
              onChange={field("winner_id")}
              placeholder="No winner yet"
              allowNone
              disabled={!canEditDetails}
            />
          </Field>
        </Section>

        <Section title="Visibility">
          <div className="grid gap-3 @md:grid-cols-2">
            <Toggle
              checked={form.is_public}
              onChange={field("is_public")}
              label="Public"
              hint="Listed on the Events page"
            />
            <Toggle
              checked={form.is_featured}
              onChange={field("is_featured")}
              label="Featured"
              hint="Pinned first while upcoming or live"
            />
            <Toggle
              checked={form.is_trophycase}
              onChange={field("is_trophycase")}
              label="Trophy case"
              hint="The winner shows it on their team page"
            />
            <Toggle
              checked={form.registration_open}
              onChange={field("registration_open")}
              label="Registration open"
            />
          </div>
        </Section>

        <Section title="Links">
          <div className="grid gap-3 @md:grid-cols-2">
            {url("bracket_link", "Bracket")}
            {url("stream_link", "Stream")}
            {url("secondary_stream_link", "Second stream")}
            {url("discord_link", "Discord")}
            {url("registration_link", "Registration")}
            {url("rules_document", "Rules")}
          </div>
          <Field label="Hashtag" htmlFor="event-hashtag" className="max-w-xs">
            <Input
              id="event-hashtag"
              value={form.twitter_hashtag}
              onChange={(e) => field("twitter_hashtag")(e.target.value)}
              placeholder="#EventName"
            />
          </Field>
        </Section>

        <Section title="Format & prizes">
          <div className="grid gap-3 @lg:grid-cols-3">
            <Field label="Format" htmlFor="event-format">
              <Input
                id="event-format"
                value={form.format}
                onChange={(e) => field("format")(e.target.value)}
                placeholder="e.g. Double elimination"
              />
            </Field>
            <Field label="Game mode" htmlFor="event-mode">
              <Input
                id="event-mode"
                value={form.game_mode}
                onChange={(e) => field("game_mode")(e.target.value)}
                placeholder="e.g. 5v5 Bo3"
              />
            </Field>
            <Field label="Division">
              <Segmented
                size="sm"
                value={form.division}
                onChange={field("division")}
                options={[
                  { value: "", label: "None" },
                  { value: "open", label: "Open" },
                  { value: "honors", label: "Honors" },
                ]}
              />
            </Field>
            <Field label="Prize pool" htmlFor="event-prize">
              <div className="flex gap-2">
                <Input
                  id="event-prize"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.prize_pool}
                  onChange={(e) => field("prize_pool")(e.target.value)}
                />
                <Select
                  value={form.prize_currency}
                  onValueChange={field("prize_currency")}
                  disabled={!canEditDetails}
                >
                  <SelectTrigger className="w-24">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["USD", "CAD", "EUR", "GBP"].map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </Field>
            <Field label="Entry fee" htmlFor="event-fee">
              <Input
                id="event-fee"
                type="number"
                min={0}
                step="0.01"
                value={form.entry_fee}
                onChange={(e) => field("entry_fee")(e.target.value)}
              />
            </Field>
            <Field label="Max teams" htmlFor="event-max">
              <Input
                id="event-max"
                type="number"
                min={1}
                value={form.max_teams}
                onChange={(e) => field("max_teams")(e.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Registration deadline"
            htmlFor="event-deadline"
            className="max-w-xs"
          >
            <Input
              id="event-deadline"
              type="datetime-local"
              value={form.registration_deadline}
              onChange={(e) => field("registration_deadline")(e.target.value)}
            />
          </Field>
        </Section>
      </fieldset>

      {event && (
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="font-semibold">
              Bracket matches ({eventMatches.length})
            </h3>
            <Button type="button" size="sm" variant="outline" asChild>
              <Link to={`/admin/matches/new?event=${event.id}`}>
                <Plus /> Add match
              </Link>
            </Button>
          </div>
          {eventMatches.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No matches in this event yet.
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl border-2">
              {eventMatches.map((m) => (
                <Link
                  key={m.id}
                  to={`/admin/matches/${m.id}?event=${event.id}`}
                  className="hover:bg-muted/50 flex items-center gap-3 border-b px-3 py-2 last:border-b-0"
                >
                  <Pill className="font-mono">
                    R{m.event_match!.round}·{m.event_match!.num_in_bracket}
                  </Pill>
                  <div className="min-w-0 flex-1">
                    <MatchRowContent match={m} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {canEditDetails && (
        <SaveBar
          dirty={dirty}
          creating={!event}
          saving={saving}
          onDiscard={discard}
          saveLabel={event ? "Save event" : "Create event"}
          canSave={problems.length === 0}
        />
      )}
      {!canEditDetails && <div className="pb-4" />}
    </form>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <h3 className="text-muted-foreground border-b pb-1 text-sm font-semibold tracking-wide uppercase">
        {title}
      </h3>
      {children}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="hover:bg-muted/40 flex cursor-pointer items-start gap-3 rounded-lg border p-2.5">
      <Switch checked={checked} onCheckedChange={onChange} className="mt-0.5" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && (
          <span className="text-muted-foreground block text-xs">{hint}</span>
        )}
      </span>
    </label>
  );
}
