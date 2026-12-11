import { useCallback, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FeedbackContext,
  type ConfirmOptions,
  type Feedback,
  type Toast,
} from "../lib/feedback";

const TOAST_MS = { success: 5000, info: 7000, error: 12000 };

// Toasts and confirm dialogs for the admin pages
export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback(
    (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)),
    [],
  );

  const toast = useCallback(
    (next: Omit<Toast, "id">) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-4), { ...next, id }]);
      setTimeout(() => dismiss(id), TOAST_MS[next.type]);
    },
    [dismiss],
  );

  const [pending, setPending] = useState<
    (ConfirmOptions & { resolve: (ok: boolean) => void }) | null
  >(null);
  const [typed, setTyped] = useState("");

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setTyped("");
        setPending({ ...options, resolve });
      }),
    [],
  );

  const close = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };

  const value: Feedback = useMemo(() => ({ toast, confirm }), [toast, confirm]);
  const canConfirm =
    !pending?.requireText ||
    typed.trim().toLowerCase() === pending.requireText.toLowerCase();

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      <Dialog open={!!pending} onOpenChange={(open) => !open && close(false)}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canConfirm) close(true);
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>{pending?.title}</DialogTitle>
              {pending?.description && (
                <DialogDescription asChild>
                  <div>{pending.description}</div>
                </DialogDescription>
              )}
            </DialogHeader>
            {pending?.requireText && (
              <div className="space-y-2">
                <p className="text-sm">
                  Type{" "}
                  <span className="bg-muted rounded px-1 font-mono">
                    {pending.requireText}
                  </span>{" "}
                  to confirm.
                </p>
                <Input
                  autoFocus
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  className="font-mono"
                />
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => close(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={pending?.destructive ? "destructive" : "default"}
                disabled={!canConfirm}
                autoFocus={!pending?.requireText}
              >
                {pending?.confirmLabel ?? "Confirm"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.type === "error" ? "alert" : "status"}
            className={`bg-card animate-in fade-in slide-in-from-bottom-2 pointer-events-auto flex gap-3 rounded-xl border-2 p-3 shadow-lg ${
              t.type === "error"
                ? "border-red-500/60"
                : t.type === "success"
                  ? "border-green-500/50"
                  : ""
            }`}
          >
            {t.type === "error" ? (
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-500" />
            ) : t.type === "success" ? (
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-500" />
            ) : (
              <Info className="text-primary mt-0.5 size-5 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{t.title}</div>
              {t.description && (
                <div className="text-muted-foreground text-sm break-words">
                  {t.description}
                </div>
              )}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              className="text-muted-foreground hover:text-foreground h-fit cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}
