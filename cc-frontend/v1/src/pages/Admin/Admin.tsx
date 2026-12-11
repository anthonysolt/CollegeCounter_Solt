import { useState } from "react";
import { NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { getAuth, signOut } from "firebase/auth";
import {
  CalendarRange,
  ChevronDown,
  CloudDownload,
  Image,
  LayoutDashboard,
  LogOut,
  Shield,
  Swords,
  Trophy,
  User,
  Users,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { cn } from "@/lib/utils";
import { FeedbackProvider } from "./components/FeedbackProvider";
import { clearPersisted } from "./lib/persist";
import Dashboard from "./pages/Dashboard";
import MatchesPage from "./pages/Matches";
import TeamsPage from "./pages/Teams";
import PlayersPage from "./pages/Players";
import EventsPage from "./pages/Events";
import CompetitionsPage from "./pages/Competitions";
import ImportPage from "./pages/Import";
import ToolsPage from "./pages/Tools";
import GraphicPage from "./pages/Graphic";
import { Empty } from "./components/ui";

const NAV = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/matches", label: "Matches", icon: Swords },
  { to: "/admin/teams", label: "Teams", icon: Users },
  { to: "/admin/players", label: "Players", icon: User },
  { to: "/admin/events", label: "Events", icon: Trophy },
  { to: "/admin/competitions", label: "Competitions", icon: CalendarRange },
  { to: "/admin/import", label: "Import", icon: CloudDownload },
  { to: "/admin/tools", label: "Tools", icon: Wrench },
  { to: "/admin/graphic", label: "Graphic", icon: Image },
];

export default function Admin() {
  useDocumentTitle("Admin");
  const navigate = useNavigate();
  const user = getAuth().currentUser;

  const handleSignOut = async () => {
    await signOut(getAuth());
    // Drafts and in-progress imports are per sign-in
    clearPersisted("");
    navigate("/signin");
  };

  return (
    <FeedbackProvider>
      <div className="mx-auto flex max-w-[1600px] flex-col md:flex-row">
        {/* Phones: one compact bar with a section menu */}
        <MobileBar email={user?.email} onSignOut={handleSignOut} />

        {/* Tablets: an icon rail. Wide screens: a labelled sidebar. */}
        <aside className="top-(--navbar-height) hidden h-[calc(100dvh-var(--navbar-height))] shrink-0 flex-col border-r-2 px-2 py-4 md:sticky md:flex xl:w-52 xl:px-3">
          <div className="mb-3 flex items-center justify-center gap-2 xl:justify-start xl:px-2">
            <Shield className="text-primary size-5" />
            <span className="font-block hidden text-xl tracking-wide xl:inline">
              Admin
            </span>
          </div>
          <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={label}
                className={({ isActive }) =>
                  cn(
                    "flex items-center justify-center gap-2 rounded-xl border-2 border-transparent p-2 text-sm transition-colors xl:justify-start xl:px-3",
                    isActive
                      ? "bg-muted border-border text-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  )
                }
              >
                <Icon className="size-4 shrink-0" />
                <span className="sr-only xl:not-sr-only">{label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="mt-2 border-t-2 pt-3">
            {user?.email && (
              <div className="text-muted-foreground mb-1 hidden truncate px-2 text-xs xl:block">
                {user.email}
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSignOut}
              title="Sign out"
              className="w-full justify-center xl:justify-start"
            >
              <LogOut />
              <span className="sr-only xl:not-sr-only">Sign out</span>
            </Button>
          </div>
        </aside>

        {/* Pages lay themselves out by the width they get, not the screen's */}
        <main className="@container/main min-w-0 flex-1 px-4 pt-4 pb-10 md:px-6">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="matches" element={<MatchesPage />} />
            <Route path="matches/:matchId" element={<MatchesPage />} />
            <Route path="teams" element={<TeamsPage />} />
            <Route path="teams/:teamId" element={<TeamsPage />} />
            <Route path="players" element={<PlayersPage />} />
            <Route path="players/:playerId" element={<PlayersPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="events/:eventId" element={<EventsPage />} />
            <Route path="competitions" element={<CompetitionsPage />} />
            <Route path="import" element={<ImportPage />} />
            <Route path="tools" element={<ToolsPage />} />
            <Route path="graphic" element={<GraphicPage />} />
            <Route
              path="*"
              element={
                <Empty title="No admin page here">
                  Pick a section from the menu.
                </Empty>
              }
            />
          </Routes>
        </main>
      </div>
    </FeedbackProvider>
  );
}

function MobileBar({
  email,
  onSignOut,
}: {
  email?: string | null;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const current =
    NAV.slice(1).find((item) => pathname.startsWith(item.to)) ?? NAV[0];
  const CurrentIcon = current.icon;

  return (
    <div className="bg-background/90 top-(--navbar-height) sticky z-30 flex items-center gap-2 border-b-2 px-4 py-2 backdrop-blur-md md:hidden">
      <Shield className="text-primary size-4" />
      <span className="font-block tracking-wide">Admin</span>
      <span className="text-muted-foreground">/</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm">
            <CurrentIcon /> {current.label} <ChevronDown />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2 rounded-md px-2 py-2 text-sm",
                  isActive ? "bg-muted" : "hover:bg-muted/50",
                )
              }
            >
              <Icon className="size-4" /> {label}
            </NavLink>
          ))}
          <div className="mt-1 border-t pt-1">
            {email && (
              <div className="text-muted-foreground truncate px-2 py-1 text-xs">
                {email}
              </div>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="hover:bg-muted/50 flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm"
            >
              <LogOut className="size-4" /> Sign out
            </button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
