import { useEffect, useState } from "react";
import { Timer as Clock, Square } from "lucide-react";
import { toast } from "sonner";
import { save } from "../../services/api";
import { Button } from "../ui/button";
import { time } from "../ui/common";
import { day } from "../../features/planner/Planner";

export default function Timer({ lesson }: { lesson: string }) {
  const [session, set] = useState<{ lesson: string; start: number }>(),
    [now, tick] = useState(0),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!session) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    const interval = setInterval(() => tick(Date.now()), 1000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("beforeunload", warn);
    };
  }, [session]);
  async function toggle() {
    if (!session) {
      tick(Date.now());
      set({ lesson, start: Date.now() });
      return;
    }
    const seconds = Math.max(
      1,
      Math.floor((Date.now() - session.start) / 1000),
    );
    wait(true);
    if (
      await save("sessions", {
        date: day(new Date(session.start)),
        lesson_id: session.lesson,
        seconds,
      })
    ) {
      set(undefined);
      toast.success("Study session recorded");
    }
    wait(false);
  }
  return (
    <Button disabled={busy} variant="secondary" onClick={toggle}>
      {session ? (
        <>
          <Square />
          {time(Math.max(0, Math.floor((now - session.start) / 1000)))} · Stop &
          save
        </>
      ) : (
        <>
          <Clock />
          Start study timer
        </>
      )}
    </Button>
  );
}
