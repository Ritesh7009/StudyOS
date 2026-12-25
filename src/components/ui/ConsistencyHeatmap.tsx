import { useMemo } from "react";
import { mins } from "./common";

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function heatLevel(sec: number): string {
  if (!sec || sec <= 0) return "var(--line)";
  const m = sec / 60;
  if (m < 20) return "color-mix(in srgb, var(--accent) 30%, var(--line))";
  if (m < 45) return "color-mix(in srgb, var(--accent) 55%, var(--line))";
  if (m < 90) return "color-mix(in srgb, var(--accent) 80%, var(--line))";
  return "var(--accent)";
}

const WEEKDAY_LABELS = ["", "M", "", "W", "", "F", ""];

export default function ConsistencyHeatmap({
  days,
  weeksCount = 12,
}: {
  days: Record<string, number>;
  weeksCount?: number;
}) {
  const { weeks, monthLabels } = useMemo(() => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    // Align end to Saturday of current week so weekday rows match Sun..Sat
    const totalDays = weeksCount * 7;
    const end = new Date(today);
    const start = new Date(end);
    start.setDate(end.getDate() - (totalDays - 1));
    // Shift start back to Sunday so rows are aligned consistently
    const startDow = start.getDay();
    start.setDate(start.getDate() - startDow);

    const cols: { date: string; sec: number; future: boolean; label: string }[][] = [];
    const labels: { index: number; text: string }[] = [];
    let lastMonth = -1;

    const cursor = new Date(start);
    let weekIdx = 0;
    while (cursor <= end || cols.length < weeksCount) {
      const col: { date: string; sec: number; future: boolean; label: string }[] = [];
      let monthShown = false;
      for (let r = 0; r < 7; r++) {
        const key = toLocalDateKey(cursor);
        const future = cursor > end;
        if (!future && cursor.getMonth() !== lastMonth && !monthShown && cursor.getDate() <= 7) {
          lastMonth = cursor.getMonth();
          monthShown = true;
          labels.push({
            index: weekIdx,
            text: cursor.toLocaleDateString(undefined, { month: "short" }),
          });
        }
        const formatted = cursor.toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        col.push({
          date: key,
          sec: future ? 0 : Math.max(0, Number(days[key] || 0)),
          future,
          label: formatted,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
      weekIdx++;
      if (cols.length >= weeksCount + 1) break;
    }

    return { weeks: cols, monthLabels: labels };
  }, [days, weeksCount]);

  return (
    <div className="heatmap-card">
      <div className="heatmap-scroll">
        <div
          className="heatmap-grid"
          role="img"
          aria-label={`Study consistency heatmap for the last ${weeksCount} weeks`}
          style={{ ["--heat-weeks" as string]: String(weeks.length) }}
        >
          <div className="heatmap-months" aria-hidden="true">
            <span className="heatmap-weekday-spacer" />
            {weeks.map((_, wi) => {
              const hit = monthLabels.find((m) => m.index === wi);
              return (
                <span key={wi} className="heatmap-month-label">
                  {hit?.text || ""}
                </span>
              );
            })}
          </div>
          <div className="heatmap-body">
            <div className="heatmap-weekdays" aria-hidden="true">
              {WEEKDAY_LABELS.map((lbl, i) => (
                <span key={i} className="heatmap-weekday-label">
                  {lbl}
                </span>
              ))}
            </div>
            <div className="heatmap-cols">
              {weeks.map((week, wi) => (
                <div className="heatmap-col" key={wi}>
                  {week.map((cell) => (
                    <span
                      key={cell.date}
                      className={
                        "heat-cell" + (cell.future ? " is-future" : "")
                      }
                      title={
                        cell.future
                          ? ""
                          : `${cell.label} · ${cell.sec > 0 ? mins(cell.sec) : "No study recorded"}`
                      }
                      style={{
                        background: cell.future
                          ? "transparent"
                          : heatLevel(cell.sec),
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="heatmap-footer">
        <small>Recorded study minutes per day</small>
        <div className="heat-legend" aria-label="Activity intensity scale">
          <span className="heat-legend-text">Less</span>
          <i className="heat-legend-swatch" style={{ background: heatLevel(0) }} />
          <i className="heat-legend-swatch" style={{ background: heatLevel(10 * 60) }} />
          <i className="heat-legend-swatch" style={{ background: heatLevel(30 * 60) }} />
          <i className="heat-legend-swatch" style={{ background: heatLevel(60 * 60) }} />
          <i className="heat-legend-swatch" style={{ background: heatLevel(100 * 60) }} />
          <span className="heat-legend-text">More</span>
        </div>
      </div>
    </div>
  );
}
