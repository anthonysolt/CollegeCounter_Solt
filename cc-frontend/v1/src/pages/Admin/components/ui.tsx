import { AlertCircle, ArrowLeft, RotateCcw, Save } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import { cn } from "@/lib/utils";
import { statusLabel } from "../lib/format";

// The site's page header: Blockletter title over a rule
export function PageHeader({
  title,
  actions,
}: {
  title: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="min-w-0 text-3xl leading-none @3xl:text-4xl">
          {title}
        </h1>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <hr className="mt-3" />
    </div>
  );
}

// A bordered block, like the site's match and event cards
export function Panel({
  title,
  description,
  actions,
  className,
  children,
  tone,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
  tone?: "danger" | "warning";
}) {
  return (
    <section
      className={cn(
        // Its contents lay out by the panel's width
        "bg-card @container rounded-xl border-2 p-4",
        tone === "danger" && "border-red-500/40",
        tone === "warning" && "border-amber-500/50",
        className,
      )}
    >
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="leading-tight">{title}</h2>}
            {description && (
              <p className="text-muted-foreground mt-0.5 text-sm">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-muted-foreground text-xs">
        {label}
      </Label>
      {children}
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}

// The site's segmented toggle (see the Matches page's Live/Upcoming/Past)
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: React.ReactNode }[];
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      role="radiogroup"
      className={cn(
        "flex rounded-xl border-2 p-0.5",
        size === "sm" ? "h-9" : "h-11",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex flex-1 items-center justify-center rounded-lg px-3 whitespace-nowrap transition-colors",
              size === "sm" ? "text-sm" : "font-semibold",
              active
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:text-foreground cursor-pointer",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  scheduled: "border-blue-400/40 text-blue-300",
  in_progress: "border-red-500/50 text-red-400",
  completed: "border-green-500/40 text-green-400",
  cancelled: "border-muted-foreground/40 text-muted-foreground line-through",
};

export function StatusBadge({
  status,
  variant = "pill",
}: {
  status: string;
  variant?: "pill" | "dot";
}) {
  if (variant === "dot")
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1 text-xs",
          DOT_STYLES[status] ?? "text-muted-foreground",
        )}
      >
        <span
          className={cn(
            "size-1.5 rounded-full bg-current",
            status === "in_progress" && "animate-pulse",
          )}
        />
        {statusLabel(status)}
      </span>
    );
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        STATUS_STYLES[status] ?? "text-muted-foreground",
      )}
    >
      {status === "in_progress" && (
        <span className="size-1.5 animate-pulse rounded-full bg-red-500" />
      )}
      {statusLabel(status)}
    </span>
  );
}

const DOT_STYLES: Record<string, string> = {
  scheduled: "text-blue-300",
  in_progress: "text-red-400",
  completed: "text-green-400",
  cancelled: "text-muted-foreground line-through",
};

export function Pill({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-muted text-muted-foreground inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <div className="text-muted-foreground flex items-center justify-center gap-2 py-12">
      <Spinner className="size-5" />
      {label}
    </div>
  );
}

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-red-500/40 p-6 text-center">
      <AlertCircle className="size-6 text-red-500" />
      <p>{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function Empty({
  icon,
  title,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="text-muted-foreground flex flex-col items-center gap-2 px-4 py-10 text-center">
      {icon && <div className="[&_svg]:size-10">{icon}</div>}
      <div className="text-foreground font-semibold">{title}</div>
      {children && <div className="text-sm">{children}</div>}
    </div>
  );
}

// A list beside the selected item's editor, when the content area is wide
// enough for both; otherwise only one shows: the editor when something is
// selected, else the list.
export function MasterDetail({
  list,
  detail,
  showDetail,
  backTo,
}: {
  list: React.ReactNode;
  detail: React.ReactNode;
  showDetail: boolean;
  backTo: string;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 @4xl/main:grid-cols-[320px_minmax(0,1fr)] @6xl/main:grid-cols-[380px_minmax(0,1fr)]">
      <div
        className={cn(
          "min-w-0 @4xl/main:sticky @4xl/main:top-[calc(var(--navbar-height)+1rem)]",
          showDetail && "hidden @4xl/main:block",
        )}
      >
        {list}
      </div>
      <div
        className={cn("@container min-w-0", !showDetail && "hidden @4xl/main:block")}
      >
        {showDetail && (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 mb-2 @4xl/main:hidden"
            asChild
          >
            <Link to={backTo}>
              <ArrowLeft /> Back to list
            </Link>
          </Button>
        )}
        {detail}
      </div>
    </div>
  );
}

// The list half of a MasterDetail: scrolls on its own beside an editor
export function ListPanel({
  header,
  children,
  footer,
}: {
  header: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="bg-card flex flex-col rounded-xl border-2 @4xl/main:h-[calc(100dvh-var(--navbar-height)-2rem)]">
      <div className="space-y-2 border-b-2 p-2.5">{header}</div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer && (
        <div className="text-muted-foreground border-t-2 px-3 py-1.5 text-xs">
          {footer}
        </div>
      )}
    </div>
  );
}

// Small wrapping toggles for list filters; unlike Segmented they never clip
export function Chips<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: React.ReactNode }[];
}) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-lg border-2 px-2 py-0.5 text-xs transition-colors",
              active
                ? "bg-muted border-border text-foreground"
                : "text-muted-foreground hover:text-foreground cursor-pointer border-transparent",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// One row of a ListPanel, linking to the item's editor
export function ListRow({
  to,
  active,
  children,
}: {
  to: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "block border-b px-3 py-1.5 transition-colors last:border-b-0",
        active
          ? "bg-muted border-l-primary border-l-4 pl-2"
          : "hover:bg-muted/50",
      )}
    >
      {children}
    </Link>
  );
}

// Save/discard bar that sticks to the bottom of a form while it has edits
export function SaveBar({
  dirty,
  saving,
  onDiscard,
  saveLabel = "Save changes",
  canSave = true,
  creating = false,
  extra,
}: {
  dirty: boolean;
  saving: boolean;
  onDiscard: () => void;
  saveLabel?: string;
  canSave?: boolean;
  // A new record: saving needs no edits, and the bar says "draft"
  creating?: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "bg-background/90 sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap items-center gap-2 border-t-2 px-4 py-3 backdrop-blur-md",
      )}
    >
      <div className="text-muted-foreground mr-auto flex items-center gap-2 text-sm">
        {dirty ? (
          <>
            <span className="bg-primary size-2 rounded-full" />
            {creating ? "Draft" : "Unsaved changes"}, kept if you reload
          </>
        ) : creating ? (
          "New"
        ) : (
          "No changes"
        )}
      </div>
      {extra}
      {dirty && (
        <Button
          type="button"
          variant="ghost"
          onClick={onDiscard}
          disabled={saving}
        >
          <RotateCcw /> {creating ? "Clear" : "Discard"}
        </Button>
      )}
      <Button
        type="submit"
        disabled={(!dirty && !creating) || saving || !canSave}
      >
        {saving ? <Spinner /> : <Save />}
        {saving ? "Saving..." : saveLabel}
      </Button>
    </div>
  );
}

// "Show more" paging for long lists
export function ShowMore({
  shown,
  total,
  onMore,
}: {
  shown: number;
  total: number;
  onMore: () => void;
}) {
  if (shown >= total) return null;
  return (
    <div className="p-3">
      <Button variant="outline" size="sm" className="w-full" onClick={onMore}>
        Show more ({total - shown} left)
      </Button>
    </div>
  );
}
