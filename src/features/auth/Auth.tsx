import { useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  UserRound,
  BookOpen,
  Layers,
  CheckCircle2,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { toast } from "sonner";
import authLibraryArch from "../../assets/images/auth_library_arch_1798464867113.jpg";
import { auth, googleProvider } from "../../lib/firebase";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { ProgressRing, TiltStage } from "../../components/ui/Motion";
import LegalModal, { type LegalTopic } from "../marketing/LegalModal";

type AuthMode = "signin" | "signup" | "reset";

const schema = z.object({
  name: z.string().optional(),
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters"),
});

const resetSchema = z.object({
  email: z.email("Enter a valid email address"),
});

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || "";
  switch (code) {
    case "auth/operation-not-allowed":
      return "Email sign-in is unavailable. Try Google instead.";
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
    case "auth/cancelled-popup-request":
      return "Another sign-in window is already open. Complete or close it and retry.";
    case "auth/popup-blocked":
      return "Browser blocked the sign-in popup. Allow popups for this site and retry.";
    case "auth/user-token-expired":
    case "auth/requires-recent-login":
      return "Your session expired. Please sign in again.";
    case "auth/unauthorized-domain":
      return "Sign-in is unavailable on this domain. Open currio.ai.studio to try again.";
    default:
      return (err as Error)?.message || "Authentication failed. Please try again.";
  }
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.18 7.18 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
      />
    </svg>
  );
}

export default function Auth({
  initialMode = "signin",
}: {
  initialMode?: AuthMode;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [legal, setLegal] = useState<LegalTopic | null>(null);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
    clearErrors,
  } = useForm({ resolver: zodResolver(schema) });

  const reduced = useReducedMotion();
  const nextParam = (() => {
    try {
      const raw = new URLSearchParams(window.location.search).get("next") || "";
      if (
        raw.startsWith("/") &&
        !raw.startsWith("//") &&
        !raw.startsWith("/login") &&
        !raw.startsWith("/signin") &&
        !raw.startsWith("/signup") &&
        !raw.startsWith("/register")
      ) {
        return raw;
      }
      return "";
    } catch {
      return "";
    }
  })();
  const goingToImport = nextParam.startsWith("/courses/import");
  const isSignup = mode === "signup";
  const isReset = mode === "reset";

  function switchMode(next: AuthMode) {
    setMode(next);
    setError("");
    setNotice("");
    clearErrors();
  }

  async function onEmailSubmit(data: z.infer<typeof schema>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (isSignup) {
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
    if (busy) return;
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

  async function onResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const rawEmail = (getValues("email") || "").trim();
    const parsed = resetSchema.safeParse({ email: rawEmail });
    if (!parsed.success) {
      setError("Enter a valid email address to receive a reset link.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await sendPasswordResetEmail(auth, parsed.data.email);
      setNotice(
        `Password reset link sent to ${parsed.data.email}. Check your inbox.`,
      );
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section className="landscape">
        <img
          src={authLibraryArch}
          alt=""
          referrerPolicy="no-referrer"
          className="landscape-img"
          aria-hidden="true"
          onError={(e) => {
            if (!e.currentTarget.src.endsWith("/alpine.webp"))
              e.currentTarget.src = "/alpine.webp";
          }}
        />
        <div className="landscape-scrim" aria-hidden="true" />
        <Link to="/" aria-label="Currio home" className="w-fit relative z-10">
          <Logo />
        </Link>
        <div className="landscape-copy relative z-10">
          <h1>
            Turn curiosity
            <br />
            into curriculum.
          </h1>
          <p>
            Build your own courses, capture timestamped notes, and retain what
            you study with calm spaced repetition.
          </p>
          <TiltStage maxRotate={5} perspective={1200} className="mt-6">
            <div className="landscape-preview" aria-hidden="true">
              <ProgressRing value={68} size={42} stroke={3.5}>
                <span className="text-[10px] font-mono text-white">68%</span>
              </ProgressRing>
              <div className="min-w-0 grow">
                <div className="row !gap-2">
                  <BookOpen className="w-3.5 h-3.5 text-[#a5b4fc]" />
                  <strong className="text-xs text-white truncate">
                    Python Foundations
                  </strong>
                  <span className="grow" />
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#a5b4fc]" />
                </div>
                <div className="row !gap-2 text-[11px] text-white/75 mt-1">
                  <Layers className="w-3 h-3" />
                  <span>Timestamped notes · 12 cards ready</span>
                </div>
              </div>
            </div>
          </TiltStage>
        </div>
      </section>

      <section className="entry">
        <div className="entry-top">
          <Link
            to="/"
            className="text-xs font-medium muted hover:text-[var(--text)] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to overview
          </Link>
          <Theme />
        </div>

        <div className="entry-center">
          <motion.div
            key={mode}
            initial={reduced ? false : { opacity: 0.9, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="formbox"
          >
            <h1>
              {isReset
                ? "Reset your password"
                : isSignup
                  ? "Create your account"
                  : "Welcome back"}
            </h1>
            <p>
              {isReset
                ? "Enter your account email and we will send you a password recovery link."
                : isSignup
                  ? "Start building your personal learning workspace."
                  : "Sign in to your Currio workspace."}
            </p>
            {!isReset && goingToImport && (
              <p className="text-xs muted" role="status">
                After signing in, you’ll go straight to Import Studio.
              </p>
            )}

            {!isReset && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  className="google-btn"
                  disabled={busy}
                  onClick={onGoogleSignIn}
                >
                  <GoogleIcon />
                  {busy ? "Connecting…" : "Continue with Google"}
                </Button>
                <div className="divider">or with email</div>
              </>
            )}

            {isReset ? (
              <form className="stack" onSubmit={onResetSubmit} noValidate>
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
                {error && (
                  <div className="auth-alert" role="alert">
                    {error}
                  </div>
                )}
                {notice && (
                  <p className="auth-notice" role="status">
                    {notice}
                  </p>
                )}
                <Button type="submit" disabled={busy}>
                  {busy ? "Sending link…" : "Send reset link"}
                  <ArrowRight />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => switchMode("signin")}
                >
                  <ArrowLeft />
                  Back to sign in
                </Button>
              </form>
            ) : (
              <form
                className="stack"
                onSubmit={handleSubmit(onEmailSubmit)}
                noValidate
              >
                {isSignup && (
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
                    {!isSignup && (
                      <button
                        type="button"
                        className="link text-xs"
                        disabled={busy}
                        onClick={() => switchMode("reset")}
                      >
                        Forgot password?
                      </button>
                    )}
                  </span>
                  <span className="input">
                    <LockKeyhole />
                    <input
                      type={visible ? "text" : "password"}
                      autoComplete={isSignup ? "new-password" : "current-password"}
                      placeholder={
                        isSignup
                          ? "At least 8 characters"
                          : "Enter your password"
                      }
                      {...register("password")}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      className="icon"
                      title={visible ? "Hide password" : "Show password"}
                      aria-label={visible ? "Hide password" : "Show password"}
                      aria-pressed={visible}
                      onClick={() => setVisible(!visible)}
                    >
                      {visible ? <EyeOff /> : <Eye />}
                    </Button>
                  </span>
                </label>
                {(errors.email || errors.password || error) && (
                  <div className="auth-alert" role="alert">
                    {errors.email?.message || errors.password?.message || error}
                  </div>
                )}
                {notice && (
                  <p className="auth-notice" role="status">
                    {notice}
                  </p>
                )}
                <Button type="submit" disabled={busy}>
                  {busy
                    ? isSignup
                      ? "Creating account…"
                      : "Signing in…"
                    : isSignup
                      ? "Create account"
                      : "Sign in"}
                  <ArrowRight />
                </Button>
              </form>
            )}

            {!isReset && (
              <footer>
                {isSignup
                  ? "Already have an account?"
                  : "Don’t have an account?"}{" "}
                <button
                  type="button"
                  className="link"
                  onClick={() => switchMode(isSignup ? "signin" : "signup")}
                >
                  {isSignup ? "Sign in" : "Create account"}
                </button>
              </footer>
            )}
          </motion.div>
        </div>

        <div className="auth-legal">
          <button type="button" onClick={() => setLegal("privacy")}>
            Privacy Policy
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setLegal("terms")}>
            Terms of Use
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setLegal("contact")}>
            Contact &amp; Feedback
          </button>
        </div>
      </section>

      {legal && <LegalModal topic={legal} close={() => setLegal(null)} />}
    </main>
  );
}
