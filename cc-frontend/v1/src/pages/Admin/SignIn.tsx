import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

function messageFor(error: unknown) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
      case "auth/invalid-email":
        return "Wrong email or password.";
      case "auth/too-many-requests":
        return "Too many attempts. Wait a few minutes and try again.";
      case "auth/network-request-failed":
        return "Couldn't reach the sign-in service. Check your connection.";
    }
  }
  return error instanceof Error ? error.message : String(error);
}

function SignIn() {
  useDocumentTitle("Sign In");
  const navigate = useNavigate();
  const location = useLocation();
  // Back to the admin page that sent here, if any
  const from = (location.state as { from?: string } | null)?.from;
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSignIn(email: string, password: string) {
    setSubmitting(true);
    setError("");
    try {
      await signInWithEmailAndPassword(getAuth(), email, password);
      navigate(from?.startsWith("/admin") ? from : "/admin", { replace: true });
    } catch (err) {
      setError(messageFor(err));
      setSubmitting(false);
    }
  }

  return (
    <div className="app-container mx-4 flex justify-center py-12">
      <div className="bg-card w-full max-w-sm rounded-xl border-2 p-6">
        <h1 className="font-block">Sign In</h1>
        <hr className="mb-5" />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget.elements;
            handleSignIn(
              (form.namedItem("email") as HTMLInputElement).value,
              (form.namedItem("password") as HTMLInputElement).value,
            );
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input type="email" id="email" name="email" autoComplete="username" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              type="password"
              id="password"
              name="password"
              autoComplete="current-password"
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting && <Spinner />} Sign in
          </Button>
        </form>
      </div>
    </div>
  );
}

export default SignIn;
