import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ExternalLink, Search, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Logo from "@/components/Logo";
import type { Player } from "@/services/api";
import {
  pictureUploadError,
  updatePlayer,
  uploadPlayerPicture,
} from "@/services/api-team-player-edit";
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
  ShowMore,
} from "../components/ui";
import { PictureInput } from "../components/PictureInput";
import { TeamSelect } from "../components/selects";
import { useAdminPlayers, useRefresh } from "../lib/queries";
import { useDraft } from "../lib/persist";
import { useUrlFilters } from "../lib/url";
import { useToast } from "../lib/feedback";
import { apiError } from "../lib/format";

const PAGE = 150;
const FILTER_DEFAULTS = {
  q: "",
  show: "all", // all | visible | hidden | benched | teamless
  sort: "name",
};

export default function PlayersPage() {
  const { playerId } = useParams();
  const { data: players, isLoading, error, refetch } = useAdminPlayers();
  const { search } = useUrlFilters(FILTER_DEFAULTS);

  let detail: React.ReactNode;
  if (!playerId) {
    detail = (
      <Panel>
        <Empty icon={<User />} title="Pick a player to edit">
          Players are created by imports and Faceit team imports.
        </Empty>
      </Panel>
    );
  } else if (isLoading) {
    detail = <Loading label="Loading player..." />;
  } else {
    const player = players?.find((p) => p.id === playerId);
    detail = player ? (
      <PlayerEditor key={player.id} player={player} />
    ) : (
      <Panel>
        <Empty title="Player not found" />
      </Panel>
    );
  }

  return (
    <>
      <PageHeader
        title="Players"
      />
      {error ? (
        <LoadError
          message={apiError(error, "Couldn't load players.")}
          onRetry={refetch}
        />
      ) : (
        <MasterDetail
          showDetail={!!playerId}
          backTo={`/admin/players${search}`}
          list={<PlayerList players={players} loading={isLoading} />}
          detail={detail}
        />
      )}
    </>
  );
}

function PlayerList({
  players,
  loading,
}: {
  players?: Player[];
  loading: boolean;
}) {
  const { playerId } = useParams();
  const { filters, setFilter, search } = useUrlFilters(FILTER_DEFAULTS);
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    const query = filters.q.trim().toLowerCase();
    return (players ?? [])
      .filter((p) => {
        if (
          query &&
          ![p.name, p.team?.name, p.steam_id, p.faceit_id, p.id].some((text) =>
            text?.toLowerCase().includes(query),
          )
        )
          return false;
        if (filters.show === "visible") return p.visible;
        if (filters.show === "hidden") return !p.visible;
        if (filters.show === "benched") return p.benched;
        if (filters.show === "teamless") return !p.team;
        return true;
      })
      .sort((a, b) =>
        filters.sort === "elo" ? b.elo - a.elo : a.name.localeCompare(b.name),
      );
  }, [players, filters.q, filters.show, filters.sort]);

  return (
    <ListPanel
      header={
        <>
          <div className="relative">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
            <Input
              value={filters.q}
              onChange={(e) => {
                setFilter("q", e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Search name, team, Steam or Faceit ID..."
              className="pl-8"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Select
              value={filters.show}
              onValueChange={(v) => setFilter("show", v)}
            >
              <SelectTrigger className="h-8 w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All players</SelectItem>
                <SelectItem value="visible">Visible</SelectItem>
                <SelectItem value="hidden">Hidden</SelectItem>
                <SelectItem value="benched">Benched</SelectItem>
                <SelectItem value="teamless">No team</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.sort}
              onValueChange={(v) => setFilter("sort", v)}
            >
              <SelectTrigger className="h-8 w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">By name</SelectItem>
                <SelectItem value="elo">By Faceit Elo</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      }
      footer={players && `${filtered.length} of ${players.length} players`}
    >
      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <Empty title="No players match" />
      ) : (
        <>
          {filtered.slice(0, limit).map((p) => (
            <ListRow
              key={p.id}
              to={`/admin/players/${p.id}${search}`}
              active={p.id === playerId}
            >
              <div className="flex items-center gap-3">
                <Logo src={p.picture} type="player" className="size-8 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`truncate font-medium ${p.visible ? "" : "text-muted-foreground"}`}
                    >
                      {p.name}
                    </span>
                    {!p.visible && <Pill>Hidden</Pill>}
                    {p.benched && <Pill>Bench</Pill>}
                  </div>
                  <div className="text-muted-foreground truncate text-xs">
                    {p.team?.name ?? "No team"}
                  </div>
                </div>
                <span className="text-muted-foreground font-mono text-xs">
                  {p.elo}
                </span>
              </div>
            </ListRow>
          ))}
          <ShowMore
            shown={limit}
            total={filtered.length}
            onMore={() => setLimit((l) => l + PAGE)}
          />
        </>
      )}
    </ListPanel>
  );
}

interface PlayerForm {
  name: string;
  team_id: string;
  steam_id: string;
  faceit_id: string;
  elo: number;
  skill_level: number;
  benched: boolean;
  visible: boolean;
}

function PlayerEditor({ player }: { player: Player }) {
  const refresh = useRefresh();
  const toast = useToast();
  const saved: PlayerForm = {
    name: player.name,
    team_id: player.team?.id ?? "",
    steam_id: player.steam_id ?? "",
    faceit_id: player.faceit_id ?? "",
    elo: player.elo,
    skill_level: player.skill_level,
    benched: player.benched,
    visible: player.visible,
  };
  const { value: form, field, dirty, discard } = useDraft(
    `player:${player.id}`,
    saved,
  );
  const [picture, setPicture] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (dirty)
        await updatePlayer(player.id, {
          ...form,
          team_id: form.team_id || null,
        });
      if (picture) {
        try {
          await uploadPlayerPicture(player.id, picture);
          setPicture(null);
        } catch (err) {
          toast.error("Saved, but the picture wasn't", pictureUploadError(err));
        }
      }
      await refresh("players", "teams");
      discard();
      toast.success(`Saved ${form.name}`);
    } catch (err) {
      toast.error("Couldn't save the player", apiError(err, "Try again."));
    } finally {
      setSaving(false);
    }
  };

  const steamUrl = /^\d{17}$/.test(form.steam_id)
    ? `https://steamcommunity.com/profiles/${form.steam_id}`
    : null;

  return (
    <form onSubmit={save} className="bg-card rounded-xl border-2 p-4 pb-0">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-muted-foreground text-xs tracking-wide uppercase">
            Player
          </div>
          <h2 className="text-2xl">{player.name}</h2>
          {player.team && (
            <Link
              to={`/admin/teams/${player.team.id}`}
              className="text-muted-foreground text-sm hover:underline"
            >
              {player.team.name}
            </Link>
          )}
        </div>
        {steamUrl && (
          <Button type="button" variant="outline" size="sm" asChild>
            <a href={steamUrl} target="_blank" rel="noreferrer">
              <ExternalLink /> Steam profile
            </a>
          </Button>
        )}
      </div>

      <div className="space-y-5">
        <PictureInput
          type="player"
          current={player.picture}
          pending={picture}
          onPick={setPicture}
          onClear={() => setPicture(null)}
        />
        <div className="grid gap-3 @md:grid-cols-2">
          <Field label="Name" htmlFor="player-name">
            <Input
              id="player-name"
              required
              value={form.name}
              onChange={(e) => field("name")(e.target.value)}
            />
          </Field>
          <Field label="Team">
            <TeamSelect
              value={form.team_id}
              onChange={field("team_id")}
              placeholder="No team"
              allowNone
            />
          </Field>
          <Field
            label="Steam ID"
            htmlFor="player-steam"
            hint="SteamID64, the 17-digit number"
          >
            <Input
              id="player-steam"
              value={form.steam_id}
              onChange={(e) => field("steam_id")(e.target.value.trim())}
              className="font-mono"
            />
          </Field>
          <Field
            label="Faceit ID"
            htmlFor="player-faceit"
          >
            <Input
              id="player-faceit"
              value={form.faceit_id}
              onChange={(e) => field("faceit_id")(e.target.value.trim())}
              className="font-mono"
            />
          </Field>
          <Field label="Faceit Elo" htmlFor="player-elo">
            <Input
              id="player-elo"
              type="number"
              value={form.elo}
              onChange={(e) => field("elo")(Number(e.target.value) || 0)}
              className="font-mono"
            />
          </Field>
          <Field label="Faceit level (1-10)" htmlFor="player-level">
            <Input
              id="player-level"
              type="number"
              min={1}
              max={10}
              value={form.skill_level}
              onChange={(e) => field("skill_level")(Number(e.target.value) || 0)}
              className="font-mono"
            />
          </Field>
        </div>
        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={form.visible} onCheckedChange={field("visible")} />
            Visible on the site
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={form.benched} onCheckedChange={field("benched")} />
            Benched (left out when team Elo is calculated from players; an
            import that finds the player un-benches them)
          </label>
        </div>
      </div>

      <SaveBar
        dirty={dirty || !!picture}
        saving={saving}
        onDiscard={() => {
          discard();
          setPicture(null);
        }}
        saveLabel="Save player"
        canSave={!!form.name.trim() && form.skill_level >= 1 && form.skill_level <= 10}
      />
    </form>
  );
}
