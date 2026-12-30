import type { BetaFeedbackItem } from "../types";

export function redactReport(text: string) {
  return text
    .replace(/https?:\/\/[^\s]+/gi, "[link removed]")
    .replace(/\b(?:bearer|password|token|secret|api[_-]?key|authorization)\b\s*[:=]?\s*[^\n]*/gi, "[private value removed]")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi,"[email removed]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g,"[identifier removed]");
}

export function shareFeedback(item: BetaFeedbackItem) {
  const section = item.route?.split(/[/?#]/)[1] || "";
  const allowed = ["courses","revision","practice","paths","notes","library","analytics","feedback","planner","settings","quick-study","resources","mistakes"];
  return {
    title:redactReport(item.title), category:item.category, priority:item.priority,
    route:allowed.includes(section) ? "/" + section : "/",
    description:redactReport(item.description || ""), repro_steps:redactReport(item.repro_steps || ""),
    resolved:item.resolved, created_at:item.created_at,
  };
}
