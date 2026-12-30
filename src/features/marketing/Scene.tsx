import { useState } from "react";
import { Grid3X3 } from "lucide-react";
import editingCover from "../../assets/images/course_cover_editing_1798464870876.webp";
import photoFallback from "../../assets/images/course_cover_photo_1798464870222.webp";
import type { DemoLesson, Subject } from "./sample";
import "./scene.css";

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function durationToSeconds(duration: string): number {
  const parts = duration.split(":").map(Number);
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return parts[0] * 60 + parts[1];
  }
  return 180;
}

export function Scene({ subject, lesson }: { subject: Subject; lesson: DemoLesson }) {
  const [playhead, setPlayhead] = useState(() =>
    lesson.id === "trim" ? 28 : lesson.id === "color" ? 68 : 48,
  );
  const [exposure, setExposure] = useState(() => (lesson.id === "light" ? -0.4 : 0));
  const [showGrid, setShowGrid] = useState(true);
  const [slope, setSlope] = useState(1.2);
  const [tangentX, setTangentX] = useState(1.5);
  const [slices, setSlices] = useState(6);

  if (subject === "math") {
    const isDeriv = lesson.id === "math-2";
    const isArea = lesson.id === "math-3";

    // Coordinate helpers (origin at x=320, y=240; scale 62px per unit)
    const ox = 320;
    const oy = isDeriv || isArea ? 290 : 210;
    const sx = 64;
    const sy = isDeriv || isArea ? 50 : 48;

    const curvePath = Array.from({ length: 81 }, (_, i) => {
      const x = -4 + i * 0.1;
      const y = isDeriv ? 0.25 * x * x : isArea ? 0.45 * x + 0.8 : slope * x + 0.4;
      const px = ox + x * sx;
      const py = oy - y * sy;
      return `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`;
    }).join(" ");

    const txVal = tangentX;
    const tyVal = 0.25 * txVal * txVal;
    const tSlope = 0.5 * txVal;
    const tx1 = txVal - 1.8;
    const ty1 = tyVal + tSlope * (tx1 - txVal);
    const tx2 = txVal + 1.8;
    const ty2 = tyVal + tSlope * (tx2 - txVal);

    const aMin = 0;
    const aMax = 4;
    const dx = (aMax - aMin) / slices;
    const rects = Array.from({ length: slices }, (_, i) => {
      const x = aMin + i * dx;
      const h = 0.45 * x + 0.8;
      return { x, w: dx, h };
    });
    const approxArea = rects.reduce((acc, r) => acc + r.w * r.h, 0);
    const exactArea = 0.225 * 16 + 0.8 * 4;

    return (
      <figure className={"scene scene-math scene-" + lesson.id}>
        <div className="scene-svg-wrap">
          <svg
            viewBox="0 0 640 330"
            className="w-full h-auto block"
            role="img"
            aria-label={
              isDeriv
                ? `Derivative tangent line at x = ${tangentX.toFixed(1)}`
                : isArea
                  ? `Riemann sum with ${slices} rectangles`
                  : `Linear function f(x) = ${slope.toFixed(1)}x + 0.4`
            }
          >
            <g stroke="var(--line)" strokeWidth="1">
              {[64, 128, 192, 256, 320, 384, 448, 512, 576].map((x) => (
                <line key={x} x1={x} y1={0} x2={x} y2={330} />
              ))}
              {[40, 90, 140, 190, 240, 290].map((y) => (
                <line key={y} x1={0} y1={y} x2={640} y2={y} />
              ))}
            </g>
            <line x1={ox} y1={16} x2={ox} y2={316} stroke="var(--muted)" strokeWidth="1.25" opacity="0.65" />
            <line x1={24} y1={oy} x2={616} y2={oy} stroke="var(--muted)" strokeWidth="1.25" opacity="0.65" />

            {isArea &&
              rects.map((r, i) => (
                <rect
                  key={i}
                  x={ox + r.x * sx * 0.85 - 120}
                  y={oy - r.h * sy}
                  width={Math.max(2, r.w * sx * 0.85 - 1.5)}
                  height={r.h * sy}
                  rx="2"
                  fill="color-mix(in srgb, var(--accent) 20%, transparent)"
                  stroke="var(--accent)"
                  strokeWidth="1.25"
                />
              ))}

            {!isArea && (
              <path
                d={curvePath}
                fill="none"
                stroke={isDeriv ? "var(--text)" : "var(--accent)"}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            )}

            {!isDeriv && !isArea && (
              <>
                <line
                  x1={ox}
                  y1={oy - 0.4 * sy}
                  x2={ox + sx}
                  y2={oy - 0.4 * sy}
                  stroke="#9b6610"
                  strokeWidth="1.8"
                  strokeDasharray="4 4"
                />
                <line
                  x1={ox + sx}
                  y1={oy - 0.4 * sy}
                  x2={ox + sx}
                  y2={oy - (slope + 0.4) * sy}
                  stroke="#227a72"
                  strokeWidth="1.8"
                  strokeDasharray="4 4"
                />
                <circle cx={ox} cy={oy - 0.4 * sy} r={4.5} fill="var(--accent)" />
                <circle cx={ox + sx} cy={oy - (slope + 0.4) * sy} r={4.5} fill="var(--text)" />
                <text x={ox + 14} y={oy - 0.4 * sy + 16} fill="#9b6610" fontSize="11.5" fontFamily="JetBrains Mono Variable, monospace">
                  Δx = 1
                </text>
                <text x={ox + sx + 8} y={oy - (slope * 0.5 + 0.4) * sy} fill="#227a72" fontSize="11.5" fontFamily="JetBrains Mono Variable, monospace">
                  Δy = {slope.toFixed(1)}
                </text>
              </>
            )}

            {isDeriv && (
              <>
                <line
                  x1={ox + tx1 * sx}
                  y1={oy - ty1 * sy}
                  x2={ox + tx2 * sx}
                  y2={oy - ty2 * sy}
                  stroke="var(--accent)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx={ox + txVal * sx} cy={oy - tyVal * sy} r={5.5} fill="var(--accent)" />
                <text x={24} y={56} fill="var(--accent)" fontSize="12" fontFamily="JetBrains Mono Variable, monospace">
                  f′({txVal.toFixed(1)}) = {tSlope.toFixed(2)}
                </text>
              </>
            )}

            {isArea && (
              <>
                <line
                  x1={ox - 120}
                  y1={oy - 0.8 * sy}
                  x2={ox + 4 * sx * 0.85 - 120}
                  y2={oy - (0.45 * 4 + 0.8) * sy}
                  stroke="var(--accent)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <text x={24} y={56} fill="var(--accent)" fontSize="12" fontFamily="JetBrains Mono Variable, monospace">
                  Σ area ≈ {approxArea.toFixed(2)} (exact {exactArea.toFixed(2)})
                </text>
              </>
            )}

            <text x={24} y={34} fill="var(--text)" fontSize="15" fontFamily="var(--font-editorial, Georgia, serif)">
              {isDeriv ? "f(x) = 0.25x² · tangent slope" : isArea ? "∫ (0.45x + 0.8) dx · [0, 4]" : `f(x) = ${slope.toFixed(1)}x + 0.4`}
            </text>
          </svg>
        </div>

        <div className="scene-lab-bar">
          {isDeriv ? (
            <label className="scene-lab-control">
              <span>Tangent point x₀</span>
              <input
                type="range"
                min={-3}
                max={3}
                step={0.1}
                value={tangentX}
                onChange={(e) => setTangentX(Number(e.target.value))}
              />
              <output className="font-mono tabular">{tangentX.toFixed(1)}</output>
            </label>
          ) : isArea ? (
            <label className="scene-lab-control">
              <span>Slices n</span>
              <input
                type="range"
                min={2}
                max={20}
                step={1}
                value={slices}
                onChange={(e) => setSlices(Number(e.target.value))}
              />
              <output className="font-mono tabular">{slices} slices</output>
            </label>
          ) : (
            <label className="scene-lab-control">
              <span>Slope m</span>
              <input
                type="range"
                min={-2}
                max={2.6}
                step={0.1}
                value={slope}
                onChange={(e) => setSlope(Number(e.target.value))}
              />
              <output className="font-mono tabular">{slope.toFixed(1)}</output>
            </label>
          )}
        </div>
      </figure>
    );
  }

  const film = subject === "editing";
  const totalSec = durationToSeconds(lesson.duration);
  const currentTime = formatClock((playhead / 100) * totalSec);
  const activeClip = playhead < 46 ? "A-roll · Coast" : playhead < 78 ? "B-roll · Sunset" : "Color grade";

  return (
    <figure className={"scene scene-" + lesson.id}>
      <div className="scene-media-viewport">
        <img
          src={film ? editingCover : "/lake.webp"}
          referrerPolicy="no-referrer"
          alt={
            film
              ? "A camper van on a winding coastal cliff highway at blue-hour sunset"
              : "A hiker in a red jacket standing near the left third beside a calm alpine lake and misty peaks"
          }
          style={
            film
              ? {
                  transform: `scale(${lesson.id === "trim" ? 1.12 : 1.04}) translateX(${((playhead - 50) * -0.06).toFixed(2)}%)`,
                }
              : {
                  filter: `brightness(${(1 + exposure * 0.24).toFixed(2)}) contrast(${(1 + Math.abs(exposure) * 0.06).toFixed(2)})`,
                }
          }
          onError={(e) => {
            const fallback = film ? "/coast.webp" : photoFallback;
            if (!e.currentTarget.src.endsWith(fallback)) e.currentTarget.src = fallback;
          }}
        />

        {film ? (
          <div className="nle-timeline" aria-hidden="true">
            <div className="nle-ruler">
              <span>{activeClip}</span>
              <span>{lesson.duration}</span>
              <span className="nle-timecode">{currentTime}</span>
            </div>
            <div className="nle-track">
              <span className={"nle-clip nle-v1" + (playhead < 46 ? " is-hot" : "")}>A-roll · Coast</span>
              <span className={"nle-clip nle-v2" + (playhead >= 46 && playhead < 78 ? " is-hot" : "")}>B-roll · Sunset</span>
              <span className={"nle-clip nle-v3" + (playhead >= 78 ? " is-hot" : "")}>Color grade</span>
            </div>
            <div className="nle-track nle-audio-row">
              <span className="nle-clip nle-a1" />
              <span className="nle-clip nle-a2" />
            </div>
            <i className="nle-playhead" style={{ left: `${playhead}%` }} />
          </div>
        ) : (
          showGrid && (
            <div aria-hidden="true" className="thirds">
              <span className="thirds-badge">
                {exposure > 0 ? `+${exposure.toFixed(1)}` : exposure.toFixed(1)} EV · {lesson.timestamp}
              </span>
            </div>
          )
        )}
      </div>

      <div className="scene-lab-bar">
        {film ? (
          <label className="scene-lab-control">
            <span>Scrub timeline</span>
            <input
              type="range"
              min={4}
              max={96}
              value={playhead}
              onChange={(e) => setPlayhead(Number(e.target.value))}
            />
            <output className="font-mono tabular">{currentTime}</output>
          </label>
        ) : (
          <div className="scene-lab-split">
            <label className="scene-lab-control">
              <span>Exposure</span>
              <input
                type="range"
                min={-1.5}
                max={1.5}
                step={0.1}
                value={exposure}
                onChange={(e) => setExposure(Number(e.target.value))}
              />
              <output className="font-mono tabular">
                {exposure > 0 ? `+${exposure.toFixed(1)}` : exposure.toFixed(1)} EV
              </output>
            </label>
            <button
              type="button"
              className="scene-grid-toggle"
              aria-pressed={showGrid}
              onClick={() => setShowGrid((g) => !g)}
            >
              <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
              Grid
            </button>
          </div>
        )}
      </div>
    </figure>
  );
}
