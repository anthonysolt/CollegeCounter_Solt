import { createContext, useContext } from "react";

export interface Toast {
  id: number;
  type: "success" | "error" | "info";
  title: string;
  description?: string;
}

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  // Text the admin must type to enable the confirm button
  requireText?: string;
}

export interface Feedback {
  toast: (toast: Omit<Toast, "id">) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

export const FeedbackContext = createContext<Feedback | null>(null);

function useFeedback(): Feedback {
  const feedback = useContext(FeedbackContext);
  if (!feedback) throw new Error("Admin feedback used outside its provider");
  return feedback;
}

// Notify the admin: toast.success("Saved"), toast.error("Failed", reason)
export function useToast() {
  const { toast } = useFeedback();
  return {
    success: (title: string, description?: string) =>
      toast({ type: "success", title, description }),
    error: (title: string, description?: string) =>
      toast({ type: "error", title, description }),
    info: (title: string, description?: string) =>
      toast({ type: "info", title, description }),
  };
}

// Ask before doing something: `if (!(await confirm({...}))) return;`
export function useConfirm() {
  return useFeedback().confirm;
}
