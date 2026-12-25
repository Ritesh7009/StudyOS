import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  UserRound,
} from "lucide-react";
import { motion } from "motion/react";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { toast } from "sonner";
import { auth, googleProvider } from "../../lib/firebase";
import { Logo, Icon, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";

const schema = z.object({
  name: z.string().optional(),
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters"),
});

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || "";
  switch (code) {
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method, or use Google sign-in.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/weak-password":
      return "Password is too weak. Use at least 8 characters.";
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed before completing.";
    case "auth/popup-blocked":
      return "Browser blocked the sign-in popup. Allow popups for this site and retry.";
    case "auth/unauthorized-domain":
      return "This preview domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.";
    default:
      return (err as Error)?.message || "Authentication failed. Please try again.";
  }
}

export default function Auth() {
  const [signup, setSignup] = useState(false);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
    clearErrors,
  } = useForm({ resolver: zodResolver(schema) });

  async function onEmailSubmit(data: z.infer<typeof schema>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (signup) {
        const displayName = (data.name || "").trim();
        if (!displayName) {
          setError("Enter your name to create your account.");
          return;
        }
        const cred = await createUserWithEmailAndPassword(
          auth,
          data.email.trim(),
          data.password,
        );
        await updateProfile(cred.user, { displayName });
        await sendEmailVerification(cred.user);
        toast.success("Account created. Check your inbox to verify your email.");
      } else {
        await signInWithEmailAndPassword(auth, data.email.trim(), data.password);
      }
    } catch (e) {
      setError(formatAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  async function onGoogleSignIn() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e) {
      setError(formatAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  async function onResetPassword() {
    const email = (getValues("email") || "").trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter your email address above first, then click Forgot password.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await sendPasswordResetEmail(auth, email);
      setNotice(`Password reset link sent to ${email}.`);
    } catch (e) {
      setError(formatAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section className="landscape">
        <Logo />
        <h1>
          Turn scattered content
          <br />
          into structured learning.
        </h1>
      </section>
      <section className="entry">
        <Theme />
        <motion.div
          initial={{ opacity: 0.94 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="formbox"
        >
          <h1>{signup ? "Create your account" : "Welcome back"}</h1>
          <p>
            {signup
              ? "Start building your personal learning space."
              : "Sign in to your StudyOS workspace."}
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onGoogleSignIn}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.94 2.29-2 2.99v2.48h3.23c1.89-1.74 2.98-4.3 2.98-7.34 0-.35-.03-.7-.1-1.05Z"
              />
              <path
                fill="currentColor"
                d="M12.17 22c2.7 0 4.96-.9 6.61-2.43l-3.23-2.48c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.58-4.12H3.25v2.56A10 10 0 0 0 12.17 22Z"
              />
              <path
                fill="currentColor"
                d="M6.59 13.93a5.98 5.98 0 0 1 0-3.86V7.51H3.25a10 10 0 0 0 0 8.98l3.34-2.56Z"
              />
              <path
                fill="currentColor"
                d="M12.17 5.95c1.47 0 2.79.5 3.83 1.49l2.87-2.87A9.62 9.62 0 0 0 12.17 2a10 10 0 0 0-8.92 5.51l3.34 2.56c.78-2.36 2.98-4.12 5.58-4.12Z"
              />
            </svg>
            Continue with Google
          </Button>
          <div className="divider">or with email</div>
          <form className="stack" onSubmit={handleSubmit(onEmailSubmit)}>
            {signup && (
              <label>
                Name
                <span className="input">
                  <UserRound />
                  <input
                    required
                    autoComplete="name"
                    placeholder="Your name"
                    {...register("name")}
                  />
                </span>
              </label>
            )}
            <label>
              Email address
              <span className="input">
                <Mail />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  {...register("email")}
                />
              </span>
            </label>
            <label>
              <span className="row">
                <span className="grow">Password</span>
                {!signup && (
                  <button
                    type="button"
                    className="link text-xs"
                    disabled={busy}
                    onClick={onResetPassword}
                  >
                    Forgot password?
                  </button>
                )}
              </span>
              <span className="input">
                <LockKeyhole />
                <input
                  type={visible ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={
                    signup ? "At least 8 characters" : "Enter your password"
                  }
                  {...register("password")}
                />
                <Icon
                  title={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </Icon>
              </span>
            </label>
            {(errors.email || errors.password || error) && (
              <div role="alert">
                {errors.email?.message || errors.password?.message || error}
              </div>
            )}
            {notice && (
              <p className="text-sm" role="status">
                {notice}
              </p>
            )}
            <Button disabled={busy}>
              {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
              <ArrowRight />
            </Button>
          </form>
          <footer>
            {signup ? "Already have an account?" : "Don’t have an account?"}{" "}
            <button
              className="link"
              onClick={() => {
                setSignup(!signup);
                setError("");
                setNotice("");
                clearErrors();
              }}
            >
              {signup ? "Sign in" : "Create account"}
            </button>
          </footer>
        </motion.div>
      </section>
    </main>
  );
}
