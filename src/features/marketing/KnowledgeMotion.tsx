import { useEffect, useRef } from "react";

// Multi-discipline learning glyphs spanning code, math, photography, video, design, languages & study
const GLYPHS = [
  "∑", "∫", "Δ", "π", "θ", "μ", "∞", "√", "∂", "≈",
  "f(x)", "m·x", "∠", "△", "□", "○", "◇", "⊕", "→", "⇄",
  "{}", "[]", "()", "def", "fn", "py", "sql", "=>", "01", "git",
  "f/2.8", "ISO", "1/250", "EV", "35mm", "[+]", "◉", "◫", "◐", "⌖",
  "24fps", "◆", "▶", "⏸", "∿", "⫶", "cut", "LUT", "J·L", "4:3",
  "Aa", "あ", "α", "β", "é", "ñ", "字", "語", "§", "¶",
  "⌘", "✓", "✎", "⌹", "▚", "⊞", "◳", "◦", "▸", "✦",
];

// Multi-discipline concept words revealed gently on click or periphery
const FEATURE_WORDS = [
  "Photography",
  "Exposure Triangle",
  "Video Editing",
  "J-Cuts & Pacing",
  "Python",
  "Calculus",
  "Linear Functions",
  "Graphic Design",
  "Bézier Curves",
  "Languages",
  "Vocabulary",
  "Timestamped Notes",
  "Study Planner",
  "Flashcards",
  "Active Recall",
  "Focus Timer",
  "Algorithms",
  "Exam Prep",
  "Color Grading",
  "Composition",
  "Mistake Notebook",
  "Revision",
];

type Cell = {
  x: number;
  y: number;
  ox: number;
  oy: number;
  scale: number;
  glow: number;
  glyph: string;
  phase: number;
  speed: number;
  baseAlpha: number;
  nextSwap: number;
  lastCursorSwap: number;
};

type Spotlight = {
  text: string;
  x: number;
  y: number;
  start: number;
  duration: number;
  allowCenter?: boolean;
};

type TrailPoint = {
  x: number;
  y: number;
  time: number;
};

type Ripple = {
  x: number;
  y: number;
  start: number;
};

// Horizontal chromatic wash matching the video:
// warm peach left -> sky/cyan center-left -> lavender/indigo center-right -> warm peach right
function washColor(nx: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [0.0, [229, 146, 108]], // warm peach
    [0.24, [118, 173, 212]], // soft sky/cyan
    [0.52, [132, 160, 224]], // cool periwinkle
    [0.76, [154, 130, 224]], // soft lavender
    [1.0, [230, 152, 132]], // warm peach/rose
  ];
  const t = Math.max(0, Math.min(1, nx));
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    if (t >= p0 && t <= p1) {
      const k = (t - p0) / (p1 - p0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * k),
        Math.round(c0[1] + (c1[1] - c0[1]) * k),
        Math.round(c0[2] + (c1[2] - c0[2]) * k),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

export default function KnowledgeMotion() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cells: Cell[] = [];
    let raf = 0;
    let visible = true;
    let lastWordTime = 0;
    let wordIndex = 0;
    const spotlights: Spotlight[] = [];
    const trail: TrailPoint[] = [];
    const ripples: Ripple[] = [];

    // Smooth cursor state (lerped toward actual pointer)
    const pointer = {
      active: false,
      tx: -9999,
      ty: -9999,
      x: -9999,
      y: -9999,
      strength: 0,
    };

    const pickSpotlightZone = (w: number, h: number): [number, number] => {
      const zones: [number, number][] = [
        [w * (0.14 + Math.random() * 0.14), h * (0.20 + Math.random() * 0.18)],
        [w * (0.25 + Math.random() * 0.12), h * (0.16 + Math.random() * 0.11)],
        [w * (0.64 + Math.random() * 0.16), h * (0.18 + Math.random() * 0.14)],
        [w * (0.08 + Math.random() * 0.12), h * (0.46 + Math.random() * 0.16)],
        [w * (0.82 + Math.random() * 0.11), h * (0.48 + Math.random() * 0.24)],
        [w * (0.24 + Math.random() * 0.24), h * (0.82 + Math.random() * 0.10)],
        [w * (0.58 + Math.random() * 0.22), h * (0.82 + Math.random() * 0.10)],
      ];
      return zones[Math.floor(Math.random() * zones.length)];
    };

    const buildGrid = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const step = width < 640 ? 28 : 30;
      const cols = Math.ceil(width / step) + 1;
      const rows = Math.ceil(height / step) + 1;
      const offsetX = (width - (cols - 1) * step) * 0.5;
      const offsetY = (height - (rows - 1) * step) * 0.5;

      const nextCells: Cell[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          nextCells.push({
            x: offsetX + c * step,
            y: offsetY + r * step,
            ox: 0,
            oy: 0,
            scale: 1,
            glow: 0,
            glyph: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
            phase: Math.random() * Math.PI * 2,
            speed: 0.4 + Math.random() * 0.9,
            baseAlpha: 0.18 + Math.random() * 0.24,
            nextSwap: 1800 + Math.random() * 6800,
            lastCursorSwap: 0,
          });
        }
      }
      cells = nextCells;
    };

    const toLocal = (clientX: number, clientY: number): [number, number] => {
      const rect = host.getBoundingClientRect();
      return [clientX - rect.left, clientY - rect.top];
    };

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion || e.pointerType === "touch") return;
      const [lx, ly] = toLocal(e.clientX, e.clientY);
      if (!pointer.active) {
        pointer.x = lx;
        pointer.y = ly;
      }
      pointer.tx = lx;
      pointer.ty = ly;
      pointer.active = true;

      const now = performance.now();
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(lx - last.x, ly - last.y) > 10) {
        trail.push({ x: lx, y: ly, time: now });
        if (trail.length > 22) trail.shift();
      }
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (reducedMotion) return;
      // Ignore clicks on buttons/links inside the hero
      if ((e.target as HTMLElement | null)?.closest("a, button")) return;
      const [lx, ly] = toLocal(e.clientX, e.clientY);
      const now = performance.now();
      ripples.push({ x: lx, y: ly, start: now });
      if (ripples.length > 3) ripples.shift();

      spotlights.push({
        text: FEATURE_WORDS[wordIndex % FEATURE_WORDS.length],
        x: lx,
        y: ly,
        start: now,
        duration: 1900,
        allowCenter: false,
      });
      wordIndex += 1;
      if (spotlights.length > 3) spotlights.shift();
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      // Smoothly ease pointer & strength
      const targetStrength = pointer.active ? 1 : 0;
      pointer.strength += (targetStrength - pointer.strength) * 0.12;
      if (pointer.active) {
        pointer.x += (pointer.tx - pointer.x) * 0.18;
        pointer.y += (pointer.ty - pointer.y) * 0.18;
      }

      // Prune faded trail & ripples
      while (trail.length > 0 && now - trail[0].time > 780) trail.shift();
      while (ripples.length > 0 && now - ripples[0].start > 1350) ripples.shift();
      for (let i = spotlights.length - 1; i >= 0; i--) {
        if (now - spotlights[i].start > spotlights[i].duration) spotlights.splice(i, 1);
      }

      // Pure white base fading to warm porcelain at the bottom seam
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, "#ffffff");
      bgGrad.addColorStop(0.84, "#fdfcfa");
      bgGrad.addColorStop(1, "#faf7f2");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Soft translucent prism glow aura following cursor
      if (!reducedMotion && pointer.strength > 0.02) {
        const [pr, pg, pb] = washColor(pointer.x / width);
        const aura = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          12,
          pointer.x,
          pointer.y,
          210,
        );
        aura.addColorStop(0, `rgba(${pr}, ${pg}, ${pb}, ${(0.14 * pointer.strength).toFixed(3)})`);
        aura.addColorStop(0.45, `rgba(${pr}, ${pg}, ${pb}, ${(0.055 * pointer.strength).toFixed(3)})`);
        aura.addColorStop(1, `rgba(${pr}, ${pg}, ${pb}, 0)`);
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 210, 0, Math.PI * 2);
        ctx.fill();
      }

      // Periodic ambient peripheral concept word (like the video)
      if (!reducedMotion && spotlights.length === 0 && (now - lastWordTime > 650 || lastWordTime === 0)) {
        const [wx, wy] = pickSpotlightZone(width, height);
        spotlights.push({
          text: FEATURE_WORDS[wordIndex % FEATURE_WORDS.length],
          x: wx,
          y: wy,
          start: now,
          duration: 2400,
        });
        wordIndex += 1;
        lastWordTime = now;
      }

      // Center quiet zone dimensions (keeps headline, subtitle & button crystal clear)
      const cx = width * 0.5;
      const cy = height * 0.5;
      const clearRx = width < 640 ? width * 0.46 : Math.min(width * 0.34, 430);
      const clearRy = width < 640 ? height * 0.25 : Math.min(height * 0.25, 165);

      const cursorRadius = width < 640 ? 110 : 155;
      const baseGlyphSize = width < 640 ? 9.5 : 10.5;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];

        if (!reducedMotion && now > cell.nextSwap) {
          cell.glyph = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
          cell.nextSwap = now + 2600 + Math.random() * 7200;
        }

        // Elliptical clear mask around center lockup
        const cdx = (cell.x - cx) / clearRx;
        const cdy = (cell.y - cy) / clearRy;
        const cDist = Math.sqrt(cdx * cdx + cdy * cdy);
        const centerMask = cDist < 0.72 ? 0.0 : cDist < 1.28 ? (cDist - 0.72) / 0.56 : 1.0;

        // Compute cursor proximity force (subtle repulsion + glow + glyph scramble)
        let targetOx = 0;
        let targetOy = 0;
        let targetScale = 1;
        let targetGlow = 0;

        if (!reducedMotion && pointer.strength > 0.01) {
          const dx = cell.x - pointer.x;
          const dy = cell.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < cursorRadius && dist > 0.001) {
            const norm = 1 - dist / cursorRadius;
            const eased = norm * norm * (3 - 2 * norm); // smoothstep
            const push = eased * 13 * pointer.strength;
            targetOx = (dx / dist) * push;
            targetOy = (dy / dist) * push;
            targetScale = 1 + eased * 0.42 * pointer.strength;
            targetGlow = eased * pointer.strength;

            // Rapid gentle glyph morph inside the cursor core
            if (dist < 62 && now - cell.lastCursorSwap > 150) {
              cell.glyph = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
              cell.lastCursorSwap = now + Math.random() * 90;
            }
          }
        }

        // Add decaying trail wake glow & slight ripple
        if (!reducedMotion && trail.length > 0) {
          for (let t = trail.length - 1; t >= Math.max(0, trail.length - 12); t--) {
            const pt = trail[t];
            const age = (now - pt.time) / 780;
            if (age >= 1) continue;
            const d = Math.hypot(cell.x - pt.x, cell.y - pt.y);
            if (d < 86) {
              const wake = (1 - d / 86) * (1 - age) * 0.65;
              if (wake > targetGlow) targetGlow = wake;
              if (1 + wake * 0.25 > targetScale) targetScale = 1 + wake * 0.25;
            }
          }
        }

        // Add expanding click ripple wave
        if (!reducedMotion && ripples.length > 0) {
          for (let r = 0; r < ripples.length; r++) {
            const rp = ripples[r];
            const age = (now - rp.start) / 1350;
            if (age >= 1) continue;
            const radius = age * Math.max(width, height) * 0.48;
            const d = Math.hypot(cell.x - rp.x, cell.y - rp.y);
            const band = Math.abs(d - radius);
            if (band < 48 && d > 0.001) {
              const wave = (1 - band / 48) * (1 - age);
              targetOx += ((cell.x - rp.x) / d) * wave * 11;
              targetOy += ((cell.y - rp.y) / d) * wave * 11;
              targetGlow = Math.max(targetGlow, wave * 0.95);
              targetScale = Math.max(targetScale, 1 + wave * 0.38);
            }
          }
        }

        // Relax cell springs smoothly
        cell.ox += (targetOx - cell.ox) * 0.16;
        cell.oy += (targetOy - cell.oy) * 0.16;
        cell.scale += (targetScale - cell.scale) * 0.16;
        cell.glow += (targetGlow - cell.glow) * 0.14;

        // Slightly reveal glyphs near the cursor even near the inner edge (never under center text)
        const effectiveCenterMask =
          cDist < 0.72 ? 0 : Math.min(1, centerMask + cell.glow * 0.28);
        if (effectiveCenterMask <= 0.015) continue;

        // Soft fade around active spotlight words
        let wordMask = 1.0;
        for (let s = 0; s < spotlights.length; s++) {
          const sp = spotlights[s];
          const wf = Math.sin(
            Math.max(0, Math.min(1, (now - sp.start) / sp.duration)) * Math.PI,
          );
          if (wf <= 0.05) continue;
          const wdx = (cell.x - sp.x) / 92;
          const wdy = (cell.y - sp.y) / 34;
          const wd = Math.sqrt(wdx * wdx + wdy * wdy);
          if (wd < 1.15) {
            wordMask = Math.min(
              wordMask,
              Math.max(0.08, 1 - (1 - wd / 1.15) * wf * 0.92),
            );
          }
        }

        // Gentle edge fade at top & bottom seam
        const vFade =
          cell.y < 32
            ? cell.y / 32
            : cell.y > height - 48
              ? Math.max(0, (height - cell.y) / 48)
              : 1;

        const twinkle = reducedMotion
          ? 1
          : 0.72 + 0.32 * Math.sin(now * 0.0014 * cell.speed + cell.phase);

        const base = cell.baseAlpha * twinkle;
        const alpha = Math.min(
          0.95,
          (base + cell.glow * 0.56) * effectiveCenterMask * wordMask * vFade,
        );
        if (alpha <= 0.015) continue;

        // Slightly richer, darker ink tone right at the cursor peak
        const [wr, wg, wb] = washColor(cell.x / width);
        const darken = cell.glow * 0.42;
        const r = Math.round(wr * (1 - darken) + 28 * darken);
        const g = Math.round(wg * (1 - darken) + 24 * darken);
        const b = Math.round(wb * (1 - darken) + 60 * darken);

        const drawSize = baseGlyphSize * cell.scale;
        ctx.font = `${cell.glow > 0.35 ? 600 : 500} ${drawSize.toFixed(1)}px "JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace`;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.fillText(cell.glyph, cell.x + cell.ox, cell.y + cell.oy);
      }

      // Draw crisp dark spotlight concept words
      if (width >= 480) {
        for (let s = 0; s < spotlights.length; s++) {
          const sp = spotlights[s];
          const wf = Math.sin(
            Math.max(0, Math.min(1, (now - sp.start) / sp.duration)) * Math.PI,
          );
          if (wf <= 0.02) continue;

          // Keep click-spawned words out of the center headline lockup
          const sdx = (sp.x - cx) / clearRx;
          const sdy = (sp.y - cy) / clearRy;
          if (!sp.allowCenter && Math.sqrt(sdx * sdx + sdy * sdy) < 0.92) continue;

          const halo = ctx.createRadialGradient(sp.x, sp.y, 6, sp.x, sp.y, 96);
          halo.addColorStop(0, `rgba(255, 255, 255, ${(0.9 * wf).toFixed(3)})`);
          halo.addColorStop(1, "rgba(255, 255, 255, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 96, 0, Math.PI * 2);
          ctx.fill();

          const wordAlpha = Math.min(1, wf * 1.15);
          ctx.font = `450 18px "Newsreader", Georgia, serif`;
          ctx.fillStyle = `rgba(17, 17, 17, ${wordAlpha.toFixed(3)})`;
          ctx.fillText(sp.text, sp.x, sp.y);
        }
      }
    };

    const tick = (now: number) => {
      if (visible && !document.hidden) {
        draw(now);
      }
      if (!reducedMotion) {
        raf = window.requestAnimationFrame(tick);
      }
    };

    buildGrid();
    draw(performance.now());
    if (!reducedMotion) {
      raf = window.requestAnimationFrame(tick);
    }

    const onResize = () => {
      buildGrid();
      if (reducedMotion) draw(performance.now());
    };
    host.addEventListener("pointermove", onPointerMove, { passive: true });
    host.addEventListener("pointerleave", onPointerLeave, { passive: true });
    host.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("resize", onResize);

    const onVisibility = () => {
      if (document.hidden) {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      } else if (!reducedMotion && !raf) {
        raf = window.requestAnimationFrame(tick);
      }
    };
    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              visible = Boolean(entries[0]?.isIntersecting);
            },
            { threshold: 0.01 },
          )
        : null;
    observer?.observe(canvas);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.cancelAnimationFrame(raf);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerleave", onPointerLeave);
      host.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="lp-matrix-canvas" aria-hidden="true" />;
}
