import { z } from "zod";
import { isValidTimeZone } from "./date";

export const preferenceSchema = z.object({
  daily: z.number().int().min(1).max(1440),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7)
    .refine(days => new Set(days).size === days.length, "Choose distinct weekdays"),
  auto_complete: z.boolean(),
  auto_next: z.boolean(),
  theme: z.enum(["light", "dark"]),
  timezone: z.string().max(64).refine(isValidTimeZone).optional(),
  preferred_subject: z.string().trim().min(1).max(80).optional(),
  onboarding: z.enum(["pending", "done", "skipped"]).optional(),
});
export type Prefs = z.infer<typeof preferenceSchema>;
export const preferencePatch = preferenceSchema.partial().strict();

export function readPreferences(raw: Record<string, unknown>): Prefs {
  const result: Prefs = { daily: 60, days: [1,2,3,4,5], auto_complete: false, auto_next: false, theme: "dark" };
  for (const [key, field] of Object.entries(preferenceSchema.shape)) {
    const value = field.safeParse(raw[key]);
    if (value.success && value.data !== undefined) Object.assign(result, { [key]: value.data });
  }
  return result;
}
