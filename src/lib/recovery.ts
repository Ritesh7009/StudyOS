import { countsTowardStudy } from "./workload";
import { isRoutineOccurrence } from "./studySchedule";

export type RecoveryMode = "distribute" | "reschedule" | "backlog";

export type RecoveryItemResult = { id: string; reason: string };

export type RecoveryBatchResult = {
  recovered: string[];
  changed: RecoveryItemResult[];
  skipped: RecoveryItemResult[];
  failed: RecoveryItemResult[];
  unscheduled: RecoveryItemResult[];
};

export type RecoveryPrefs = {
  daily: number;
  days: number[];
  timezone?: string;
};

export type RecoveryTaskSnapshot = {
  ownerId?: string;
  done?: boolean;
  cancelled?: boolean;
  startMinute?: number | null;
  timeZone?: string | null;
  date?: string | null;
  minutes?: number;
  kind?: string;
  allocations?: unknown[];
  updatedAt?: string | null;
};

export type RecoveryTxContext = {
  getPrefs: () => Promise<RecoveryPrefs>;
  getTask: (id: string) => Promise<RecoveryTaskSnapshot | null>;
  updateTaskDate: (id: string, targetDate: string | null) => void;
};

export type RecoveryTxOutcome =
  | { status: "recovered"; reservedDate?: string | null; reservedMinutes?: number }
  | { status: "changed"; reason: string }
  | { status: "skipped"; reason: string }
  | { status: "unscheduled"; reason: string }
  | { status: "failed"; reason: string };

export type RecoveryDeps = {
  userId: string;
  parseDate: (raw: string) => string;
  studyToday: (timezone?: string) => string;
  loadDateUsage: (targetDate: string) => Promise<number>;
  runTx: (fn: (tx: RecoveryTxContext) => Promise<RecoveryTxOutcome>) => Promise<RecoveryTxOutcome>;
};

/**
 * Executes overdue untimed task recovery with strict capacity and retry safety:
 * - Failed target-date workload lookups never fall back to 0 usage; affected tasks fail retryably.
 * - External reservation state is NEVER mutated inside a retryable transaction callback; it is
 *   updated strictly after runTx resolves with status === "recovered".
 * - Current preferences (daily limit, active weekdays, timezone) and task snapshot invariants
 *   (existence, owner, done/cancelled, timing, date, minutes, allocations, updatedAt) are
 *   revalidated inside each transaction.
 *
 * Architectural limitation: client-side Firestore SDK cannot run arbitrary collection queries
 * inside runTransaction without a shared per-day capacity ledger written by every task mutation.
 * This prevents silent zero-usage overbooking, transaction-retry double-counting, and stale
 * writes, while simultaneous cross-device reservation across two different clients would require
 * a dedicated server-side capacity ledger in a future migration.
 */
export async function runOverdueRecoveryBatch(
  rawItems: Record<string, unknown>[],
  mode: RecoveryMode,
  deps: RecoveryDeps,
): Promise<RecoveryBatchResult> {
  const result: RecoveryBatchResult = {
    recovered: [],
    changed: [],
    skipped: [],
    failed: [],
    unscheduled: [],
  };

  const seen = new Set<string>();
  const reservedByDate: Record<string, number> = {};
  const dateUsageLoaded = new Map<string, number>();
  const dateUsageErrors = new Map<string, string>();

  for (const raw of rawItems) {
    const id = String(raw?.id || "").trim();
    if (!id || seen.has(id)) {
      result.skipped.push({ id: id || "unknown", reason: "Duplicate or invalid task ID." });
      continue;
    }
    seen.add(id);

    if (isRoutineOccurrence(id)) {
      result.skipped.push({ id, reason: "Routine occurrences require manual rescheduling." });
      continue;
    }

    const expectedDate = typeof raw.expected_date === "string" ? raw.expected_date : null;
    const expectedMinutes =
      raw.expected_minutes !== undefined ? Number(raw.expected_minutes) : undefined;
    const expectedUpdatedAt =
      typeof raw.expected_updated_at === "string" && raw.expected_updated_at
        ? raw.expected_updated_at
        : undefined;
    const expectedAllocCount =
      raw.expected_allocations_count !== undefined
        ? Number(raw.expected_allocations_count)
        : undefined;

    let targetDate: string | null = null;
    if (mode !== "backlog") {
      try {
        targetDate = deps.parseDate(String(raw.date || ""));
      } catch {
        result.failed.push({ id, reason: "Invalid target date." });
        continue;
      }
    }

    if (mode === "distribute" && targetDate) {
      if (!dateUsageLoaded.has(targetDate) && !dateUsageErrors.has(targetDate)) {
        try {
          const used = await deps.loadDateUsage(targetDate);
          if (!Number.isFinite(used) || used < 0) {
            throw new Error("Invalid workload usage value.");
          }
          dateUsageLoaded.set(targetDate, used);
        } catch {
          dateUsageErrors.set(
            targetDate,
            `Could not verify existing workload for ${targetDate}. Task was left unchanged — please retry.`,
          );
        }
      }
      const loadErr = dateUsageErrors.get(targetDate);
      if (loadErr) {
        result.failed.push({ id, reason: loadErr });
        continue;
      }
    }

    // Snapshot immutable values before entering the retryable transaction callback.
    const existingUsageSnapshot = targetDate ? dateUsageLoaded.get(targetDate) ?? null : null;
    const reservedSnapshot = targetDate ? reservedByDate[targetDate] || 0 : 0;

    try {
      const outcome = await deps.runTx(async (tx) => {
        const prefs = await tx.getPrefs();
        const daily = Math.floor(Number(prefs.daily) || 0);
        const validDays = Array.isArray(prefs.days)
          ? prefs.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          : [];
        const currentToday = deps.studyToday(prefs.timezone);

        const existing = await tx.getTask(id);
        if (!existing) {
          return { status: "skipped", reason: "Task no longer exists." };
        }
        if (existing.ownerId && String(existing.ownerId) !== deps.userId) {
          return { status: "failed", reason: "Not authorized to update this task." };
        }
        if (existing.done) {
          return { status: "skipped", reason: "Already completed." };
        }
        if (existing.cancelled) {
          return { status: "skipped", reason: "Task was cancelled." };
        }
        if (existing.startMinute != null || existing.timeZone) {
          return {
            status: "changed",
            reason: "Task is now timed and requires manual rescheduling.",
          };
        }

        const currentDate = typeof existing.date === "string" ? existing.date : null;
        if (!currentDate || currentDate >= currentToday) {
          return { status: "changed", reason: "Task is no longer overdue." };
        }
        if (expectedDate !== null && currentDate !== expectedDate) {
          return { status: "changed", reason: "Task date changed in another session." };
        }
        if (expectedMinutes !== undefined && Number(existing.minutes || 0) !== expectedMinutes) {
          return { status: "changed", reason: "Task duration changed in another session." };
        }
        if (expectedAllocCount !== undefined) {
          const curAlloc = Array.isArray(existing.allocations) ? existing.allocations.length : 0;
          if (curAlloc !== expectedAllocCount) {
            return {
              status: "changed",
              reason: "Task lesson allocations changed elsewhere.",
            };
          }
        }
        if (expectedUpdatedAt) {
          const curUpdated = existing.updatedAt || "";
          if (curUpdated !== expectedUpdatedAt) {
            return { status: "changed", reason: "Task was updated in another session." };
          }
        }

        if (targetDate && targetDate < currentToday) {
          return {
            status: "changed",
            reason: `Target date ${targetDate} is now in the past.`,
          };
        }

        let reservedMinutes = 0;
        let reservedDate: string | null = null;
        if (mode === "distribute" && targetDate && countsTowardStudy(existing.kind || "")) {
          if (daily <= 0 || !validDays.length) {
            return {
              status: "unscheduled",
              reason: "Your study preferences do not allow auto-distribution right now.",
            };
          }
          const weekday = new Date(`${targetDate}T12:00:00Z`).getUTCDay();
          if (!validDays.includes(weekday)) {
            return {
              status: "unscheduled",
              reason: `Target date ${targetDate} is no longer an active study weekday.`,
            };
          }
          if (existingUsageSnapshot === null) {
            return {
              status: "failed",
              reason: `Could not verify existing workload for ${targetDate}. Task was left unchanged — please retry.`,
            };
          }
          const taskMinutes = Math.max(0, Number(existing.minutes || 0));
          if (taskMinutes > daily) {
            return {
              status: "unscheduled",
              reason: `Task duration (${taskMinutes} min) exceeds your current daily limit (${daily} min).`,
            };
          }
          if (existingUsageSnapshot + reservedSnapshot + taskMinutes > daily) {
            return {
              status: "unscheduled",
              reason: `Target date ${targetDate} no longer has capacity.`,
            };
          }
          reservedDate = targetDate;
          reservedMinutes = taskMinutes;
        }

        tx.updateTaskDate(id, targetDate);
        return {
          status: "recovered",
          reservedDate,
          reservedMinutes,
        };
      });

      if (outcome.status === "recovered") {
        // Mutate shared reservation state ONLY after the transaction commits.
        if (outcome.reservedDate && outcome.reservedMinutes && outcome.reservedMinutes > 0) {
          reservedByDate[outcome.reservedDate] =
            (reservedByDate[outcome.reservedDate] || 0) + outcome.reservedMinutes;
        }
        result.recovered.push(id);
      } else if (outcome.status === "changed") {
        result.changed.push({ id, reason: outcome.reason });
      } else if (outcome.status === "skipped") {
        result.skipped.push({ id, reason: outcome.reason });
      } else if (outcome.status === "unscheduled") {
        result.unscheduled.push({ id, reason: outcome.reason });
      } else {
        result.failed.push({ id, reason: outcome.reason });
      }
    } catch (err) {
      result.failed.push({
        id,
        reason: err instanceof Error ? err.message : "Could not recover task.",
      });
    }
  }

  return result;
}
