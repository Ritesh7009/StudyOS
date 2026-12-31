/**
 * Exact Skiper39 Open Peeps CC0 sprite-sheet crowd renderer for the startup preloader.
 * Uses the bundled local sprite sheet (/peeps/all-peeps.png, 3600×2268, 15 cols × 7 rows = 105 peeps)
 * preserving the authentic #000000 ink and #ffffff fill colors on both light and dark curtains.
 * On light curtains the raw sheet renders untouched; on dark curtains each sprite receives a crisp
 * padded paper-cut #fafafa outer edge so black hair, glasses, and outfits stay 100% Skiper39 black
 * and remain clearly readable against #0d0d10 without color inversion or cell bleed.
 */

const SPRITE_URL = "/peeps/all-peeps.png";
const SHEET_COLS = 15;
const SHEET_ROWS = 7;
// Average bottom transparent padding inside each 240×324 cell (verified: min 33, avg 37, max 44).
const CELL_BOTTOM_PAD = 36;
// Padding around each cell when building the dark-curtain cutout sheet so no edge touches neighbors.
const CUTOUT_PAD = 6;
const CUTOUT_RADIUS = 2.5;
const CUTOUT_COLOR = "#fafafa";

type SpriteRect = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  col: number;
  row: number;
  index: number;
};

type CutoutSheet = {
  canvas: HTMLCanvasElement;
  cellW: number;
  cellH: number;
  pad: number;
};

type ActivePeep = {
  sprite: SpriteRect;
  x: number;
  anchorY: number;
  depth: number; // 0 (back) -> 1 (front)
  scale: number;
  direction: 1 | -1;
  timeScale: number;
  speed: number;
  phase: number;
  bounceAmp: number;
};

let cachedSheetPromise: Promise<HTMLImageElement | null> | null = null;
let cachedCutoutSheet: CutoutSheet | null = null;

function loadSpriteSheet(): Promise<HTMLImageElement | null> {
  if (!cachedSheetPromise) {
    cachedSheetPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        cachedSheetPromise = null;
        resolve(null);
      };
      img.src = SPRITE_URL;
    });
  }
  return cachedSheetPromise;
}

/**
 * Builds a padded offscreen sprite sheet once per session for dark curtains (#0d0d10).
 * Every sprite keeps its exact untouched #000000 ink and #ffffff fill pixels, backed only
 * by a crisp opaque #fafafa outer silhouette so characters remain true Skiper39 monochrome.
 */
function getCutoutSheet(img: HTMLImageElement): CutoutSheet | null {
  if (cachedCutoutSheet) return cachedCutoutSheet;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return null;
  try {
    const sw = w / SHEET_COLS;
    const sh = h / SHEET_ROWS;
    const cellW = Math.ceil(sw) + CUTOUT_PAD * 2;
    const cellH = Math.ceil(sh) + CUTOUT_PAD * 2;

    const sheet = document.createElement("canvas");
    sheet.width = cellW * SHEET_COLS;
    sheet.height = cellH * SHEET_ROWS;
    const sctx = sheet.getContext("2d");
    if (!sctx) return null;

    const mask = document.createElement("canvas");
    mask.width = cellW;
    mask.height = cellH;
    const mctx = mask.getContext("2d");
    if (!mctx) return null;

    const offsets: Array<[number, number]> = [];
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      offsets.push([Math.cos(angle) * CUTOUT_RADIUS, Math.sin(angle) * CUTOUT_RADIUS]);
    }

    for (let row = 0; row < SHEET_ROWS; row++) {
      for (let col = 0; col < SHEET_COLS; col++) {
        const sx = col * sw;
        const sy = row * sh;
        const dx = col * cellW;
        const dy = row * cellH;

        // Build solid #fafafa silhouette mask for this cell only (zero neighbor bleed).
        mctx.globalCompositeOperation = "source-over";
        mctx.clearRect(0, 0, cellW, cellH);
        mctx.drawImage(img, sx, sy, sw, sh, CUTOUT_PAD, CUTOUT_PAD, sw, sh);
        mctx.globalCompositeOperation = "source-in";
        mctx.fillStyle = CUTOUT_COLOR;
        mctx.fillRect(0, 0, cellW, cellH);

        // Stamp crisp opaque radial silhouette edge behind the original untouched sprite.
        for (let k = 0; k < offsets.length; k++) {
          sctx.drawImage(mask, dx + offsets[k][0], dy + offsets[k][1]);
        }
        sctx.drawImage(img, sx, sy, sw, sh, dx + CUTOUT_PAD, dy + CUTOUT_PAD, sw, sh);
      }
    }

    cachedCutoutSheet = { canvas: sheet, cellW, cellH, pad: CUTOUT_PAD };
    return cachedCutoutSheet;
  } catch {
    return null;
  }
}

function buildSprites(img: HTMLImageElement): SpriteRect[] {
  const sw = img.naturalWidth / SHEET_COLS;
  const sh = img.naturalHeight / SHEET_ROWS;
  const sprites: SpriteRect[] = [];
  for (let row = 0; row < SHEET_ROWS; row++) {
    for (let col = 0; col < SHEET_COLS; col++) {
      sprites.push({
        sx: col * sw,
        sy: row * sh,
        sw,
        sh,
        col,
        row,
        index: row * SHEET_COLS + col,
      });
    }
  }
  return sprites;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isDarkCurtain(host: HTMLElement | null): boolean {
  if (!host) return true;
  const bg = getComputedStyle(host).backgroundColor;
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg);
  if (m) {
    const lum = (Number(m[1]) * 0.299 + Number(m[2]) * 0.587 + Number(m[3]) * 0.114) / 255;
    return lum <= 0.5;
  }
  return !(
    host.classList.contains("over-workspace") &&
    !document.documentElement.classList.contains("light")
  );
}

export function mountCrowdCanvas(canvas: HTMLCanvasElement, host: HTMLElement | null): () => void {
  const maybeCtx = canvas.getContext("2d");
  if (!maybeCtx) return () => {};
  const ctx: CanvasRenderingContext2D = maybeCtx;

  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let disposed = false;
  let lastTs = 0;
  let darkMode = isDarkCurtain(host);
  let sheetImg: HTMLImageElement | null = null;
  let allSprites: SpriteRect[] = [];
  let spriteDeck: SpriteRect[] = [];
  let deckCursor = 0;
  let crowd: ActivePeep[] = [];

  function drawNextSprite(): SpriteRect {
    if (!spriteDeck.length || deckCursor >= spriteDeck.length) {
      spriteDeck = shuffle(allSprites);
      deckCursor = 0;
    }
    return spriteDeck[deckCursor++];
  }

  function computeBaseScale(): number {
    const fromHeight = height / 340;
    const fromWidth = width / 560;
    return Math.max(0.52, Math.min(1.06, Math.min(fromHeight, fromWidth)));
  }

  function createPeep(initialX: number | null): ActivePeep {
    const sprite = drawNextSprite();
    const depth = Math.pow(Math.random(), 0.78);
    const direction: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    const baseScale = computeBaseScale();
    const scale = baseScale * (0.86 + depth * 0.24);
    const drawW = sprite.sw * scale;
    const margin = drawW * 0.75;
    const x =
      initialX !== null
        ? initialX
        : direction === 1
          ? -margin - Math.random() * drawW * 0.6
          : width + margin + Math.random() * drawW * 0.6;

    const maxLift = Math.min(height * 0.30, sprite.sh * scale * 0.36);
    const padOffset = (CELL_BOTTOM_PAD + 14) * scale;
    const anchorY = height + padOffset - (1 - depth) * maxLift;

    const timeScale = 0.55 + Math.random() * 0.9;
    const span = Math.max(720, width + drawW * 2);
    const speed = (span / 11.5) * timeScale * (0.78 + depth * 0.34);

    return {
      sprite,
      x,
      anchorY,
      depth,
      scale,
      direction,
      timeScale,
      speed,
      phase: Math.random() * Math.PI * 2,
      bounceAmp: (6 + Math.random() * 5) * scale,
    };
  }

  function seedCrowd() {
    if (!allSprites.length) return;
    const baseScale = computeBaseScale();
    const avgDrawW = (allSprites[0].sw || 240) * baseScale;
    const slotTarget = Math.max(28, avgDrawW * 0.25);
    const count = Math.max(18, Math.min(64, Math.ceil((width + avgDrawW * 1.4) / slotTarget)));
    const startX = -avgDrawW * 0.65;
    const endX = width + avgDrawW * 0.65;
    const slotW = (endX - startX) / count;

    spriteDeck = shuffle(allSprites);
    deckCursor = 0;
    crowd = [];
    for (let i = 0; i < count; i++) {
      const jitter = (Math.random() - 0.5) * slotW * 0.9;
      crowd.push(createPeep(startX + (i + 0.5) * slotW + jitter));
    }
    crowd.sort((a, b) => a.anchorY - b.anchorY);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(rect.width || window.innerWidth));
    const nextH = Math.max(1, Math.round(rect.height || 340));
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);
    if (nextW === width && nextH === height && nextDpr === dpr && crowd.length) return;

    width = nextW;
    height = nextH;
    dpr = nextDpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    if (allSprites.length) {
      seedCrowd();
      render(0);
    }
  }

  function render(dt: number) {
    if (disposed || !sheetImg) return;
    const cutout = darkMode ? getCutoutSheet(sheetImg) : null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (dt > 0) {
      let needsSort = false;
      for (let i = 0; i < crowd.length; i++) {
        const p = crowd[i];
        p.x += p.direction * p.speed * dt;
        p.phase += Math.PI * 2 * p.timeScale * dt;
        const margin = p.sprite.sw * p.scale * 0.85;
        if ((p.direction === 1 && p.x > width + margin) || (p.direction === -1 && p.x < -margin)) {
          crowd[i] = createPeep(null);
          needsSort = true;
        }
      }
      if (needsSort) {
        crowd.sort((a, b) => a.anchorY - b.anchorY);
      }
    }

    for (let i = 0; i < crowd.length; i++) {
      const p = crowd[i];
      const dw = p.sprite.sw * p.scale;
      const dh = p.sprite.sh * p.scale;
      const bounce = reduced ? 0 : Math.abs(Math.sin(p.phase)) * p.bounceAmp;

      ctx.save();
      ctx.translate(p.x, p.anchorY - bounce);
      if (p.direction === -1) ctx.scale(-1, 1);

      if (cutout) {
        const padScaled = cutout.pad * p.scale;
        const cdw = cutout.cellW * p.scale;
        const cdh = cutout.cellH * p.scale;
        ctx.drawImage(
          cutout.canvas,
          p.sprite.col * cutout.cellW,
          p.sprite.row * cutout.cellH,
          cutout.cellW,
          cutout.cellH,
          -dw / 2 - padScaled,
          -dh - padScaled,
          cdw,
          cdh,
        );
      } else {
        ctx.drawImage(
          sheetImg,
          p.sprite.sx,
          p.sprite.sy,
          p.sprite.sw,
          p.sprite.sh,
          -dw / 2,
          -dh,
          dw,
          dh,
        );
      }

      ctx.restore();
    }
  }

  function tick(ts: number) {
    if (disposed) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    render(dt);
    rafId = requestAnimationFrame(tick);
  }

  const syncTheme = () => {
    const nextDark = isDarkCurtain(host);
    if (nextDark === darkMode) return;
    darkMode = nextDark;
    if (sheetImg && reduced) render(0);
  };

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(canvas);

  const mo =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(syncTheme)
      : null;
  if (mo) {
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    if (host) mo.observe(host, { attributes: true, attributeFilter: ["class", "style"] });
  }

  resize();

  void loadSpriteSheet().then((img) => {
    if (disposed || !img) return;
    sheetImg = img;
    allSprites = buildSprites(img);
    darkMode = isDarkCurtain(host);
    seedCrowd();
    render(0);
    canvas.classList.add("is-ready");
    if (!reduced) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  });

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    ro?.disconnect();
    mo?.disconnect();
  };
}
