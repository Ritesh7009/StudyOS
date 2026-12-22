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
  Compass,
} from "lucide-react";
import { motion } from "motion/react";
import { accept, api, type Session } from "../../services/api";
import { Logo, Icon, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
const schema = z.object({
  name: z.string().optional(),
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters"),
});
export default function Auth() {
  const [signup, set] = useState(false),
    [visible, show] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors },
    clearErrors,
  } = useForm({ resolver: zodResolver(schema) });
  async function start(mode: string, data?: unknown) {
    wait(true);
    fail("");
    try {
      accept(await api<Session>("auth/" + mode, "POST", data));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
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
          <form
            className="stack"
            onSubmit={handleSubmit((data) =>
              start(signup ? "register" : "login", data),
            )}
          >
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
              Password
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
                  onClick={() => show(!visible)}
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
            <Button disabled={busy}>
              {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
              <ArrowRight />
            </Button>
          </form>
          <div className="divider">or</div>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => start("demo")}
          >
            <Compass />
            Explore demo workspace
          </Button>
          <footer>
            {signup ? "Already have an account?" : "Don’t have an account?"}{" "}
            <button
              className="link"
              onClick={() => {
                set(!signup);
                fail("");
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
