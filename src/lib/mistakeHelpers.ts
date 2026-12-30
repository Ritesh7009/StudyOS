import type {
  MistakeCategory,
  BetaFeedbackItem,
  MistakeItem,
} from "../types";

export const MISTAKE_CATEGORIES: MistakeCategory[] = [
  "Conceptual misunderstanding",
  "Incorrect approach",
  "Implementation mistake",
  "Syntax error",
  "Missed edge case",
  "Time complexity",
  "Calculation error",
  "Other",
];

export const FEEDBACK_CATEGORIES = [
  "Bug",
  "Confusing interaction",
  "Missing feature",
  "Performance problem",
  "Visual problem",
  "General suggestion",
] as const;

export function mistakeFingerprint(input: {
  title?: string;
  topic?: string;
  practice_id?: string | null;
  category?: string;
}): string {
  const norm = (v?: string | null) =>
    (v || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);
  return [
    norm(input.title),
    norm(input.topic),
    norm(input.practice_id || ""),
    norm(input.category),
  ].join("::");
}

export function formatFeedbackMarkdown(items: Omit<BetaFeedbackItem,"id"|"updated_at">[]): string {
  const lines: string[] = [
    "# Currio Personal Beta Feedback",
    "",
    `Exported: ${new Date().toISOString()}`,
    `Total entries: ${items.length}`,
    "",
  ];
  if (!items.length) {
    lines.push("_No feedback recorded yet._");
    return lines.join("\n");
  }
  for (const item of items) {
    lines.push(`## [${item.resolved ? "Resolved" : "Open"}] ${item.title}`);
    lines.push("");
    lines.push(
      `- **Category:** ${item.category}`,
      `- **Priority:** ${item.priority}`,
      `- **Route:** \`${item.route || "/"}\``,
      `- **Recorded:** ${item.created_at}`,
      "",
    );
    if (item.description) {
      lines.push(item.description, "");
    }
    if (item.repro_steps) {
      lines.push("**Steps to reproduce:**", "", item.repro_steps, "");
    }
    lines.push("---", "");
  }
  return lines.join("\n");
}

export function formatMistakesMarkdown(items: MistakeItem[]): string {
  const lines: string[] = [
    "# Currio Mistake Notebook",
    "",
    `Exported: ${new Date().toISOString()}`,
    `Total entries: ${items.length}`,
    "",
  ];
  for (const m of items) {
    lines.push(`## [${m.resolved ? "Resolved" : "Unresolved"}] ${m.title}`);
    lines.push(
      `- **Category:** ${m.category === "Other" && m.custom_category ? m.custom_category : m.category}`,
      `- **Topic:** ${m.topic || "General"}`,
      `- **Difficulty:** ${m.difficulty || "Medium"}`,
      `- **Next review:** ${m.next_review || "Unscheduled"}`,
      "",
    );
    if (m.question) lines.push(`**Question:** ${m.question}`, "");
    if (m.attempted_answer) lines.push(`**My attempt:**\n\n${m.attempted_answer}`, "");
    if (m.correct_answer) lines.push(`**Reference answer:**\n\n${m.correct_answer}`, "");
    if (m.explanation) lines.push(`**Explanation:**\n\n${m.explanation}`, "");
    lines.push("---", "");
  }
  return lines.join("\n");
}
