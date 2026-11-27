// A bemutató működése: teljes képernyős méretezés, lapozás (→/D előre, ←/A vissza, F teljes képernyő), és a díszítő
// elemek felépítése a jelölésből. Lapozó gomb nincs; az aktuális dia a címsorban (#7) marad, újratöltés után is.

const STAGE_HEIGHT = 1080;
/** Ennél keskenyebbre nem húzzuk össze a színpadot: keskeny ablakban inkább magasabb lesz. */
const MIN_STAGE_WIDTH = 1728;
const SPRITES = "../public/sprites/";
const NEXT_KEYS = new Set(["ArrowRight", "d", "D"]);
const PREV_KEYS = new Set(["ArrowLeft", "a", "A"]);
const FULLSCREEN_KEYS = new Set(["f", "F"]);

const stage = document.querySelector(".stage");
const slides = [...document.querySelectorAll(".slide")];
let current = 0;

// ------------------------------------------------------------------ teljes képernyős méretezés
// A magasság 1080 egység; a szélesség az ablak arányát követi, így a dia mindig kitölti a képernyőt.
function fitStage() {
  const scale = Math.min(innerHeight / STAGE_HEIGHT, innerWidth / MIN_STAGE_WIDTH);
  stage.style.width = `${innerWidth / scale}px`;
  stage.style.height = `${innerHeight / scale}px`;
  stage.style.transform = `scale(${scale})`;
}
addEventListener("resize", fitStage);
fitStage();

// ------------------------------------------------------------------ pixelikonok: <i class="ico" data-icon="trophy">
for (const holder of document.querySelectorAll("[data-icon]")) {
  const path = window.PIXEL_ICONS[holder.dataset.icon];
  if (!path) continue;
  const style = holder.getAttribute("style");
  const styleAttr = style ? ` style="${style}"` : "";
  holder.outerHTML = `<svg class="${holder.className}"${styleAttr} viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

// ------------------------------------------------------------------ pixel art helyek: <div class="art" data-art="…" data-size="…">
for (const slot of document.querySelectorAll(".art[data-art]")) {
  if (slot.querySelector("img")) continue;
  slot.innerHTML = `<span class="art-label">${slot.dataset.art}<small>${slot.dataset.size ?? ""}</small></span>`;
}

// ------------------------------------------------------------------ térkép a térképfájl szövegéből
const ROBOT_DIRS = { ">": "e", "<": "w", "^": "n", "v": "s" };

/** A data-explored maszkban az „x” jelöli a felfedezett mezőket; ha nincs maszk, minden felfedezett. */
function renderMap(el) {
  const [header, ...rows] = el.dataset.map.trim().split("\n");
  const [, cols] = header.split(" ").map(Number);
  const mask = el.dataset.explored?.trim().split("\n");
  el.style.setProperty("--cols", cols);
  el.closest(".map-figure")?.style.setProperty("--cols", cols);
  el.classList.add("pixel-map");
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = rows
    .flatMap((row, y) =>
      [...row].map((char, x) => {
        const explored = !mask || mask[y]?.[x] === "x";
        const wall = char === "#";
        const tile = wall ? (explored ? "wall" : "wall-unexplored") : explored ? "empty-dirt" : "full_dirt";
        const delay = -(((x * 7 + y * 13) % 10) * 0.16);
        const content =
          char === "@"
            ? `<i class="gold-sprite" style="--shine-delay:${delay}s"></i>`
            : ROBOT_DIRS[char]
              ? `<i class="robot" data-bob data-dir="${ROBOT_DIRS[char]}"></i>`
              : "";
        return `<div class="cell" style="background-image:url(${SPRITES}${tile}.png)">${content}</div>`;
      }),
    )
    .join("");
}
document.querySelectorAll("[data-map]").forEach(renderMap);

// ------------------------------------------------------------------ MineScript kiemelés (csak megjelenítés)
const KEYWORDS = new Set([
  "set",
  "to",
  "if",
  "else",
  "while",
  "step",
  "forward",
  "turn",
  "by",
  "mine",
  "here",
  "print",
  "isThere",
  "and",
  "or",
  "not",
]);
const OPERATORS = new Set(["+", "-", "*", "=", "<>", "<", "<=", ">", ">="]);
const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function highlightToken(token) {
  if (KEYWORDS.has(token)) return `<span class="tok-kw">${token}</span>`;
  if (token === "true" || token === "false") return `<span class="tok-bool">${token}</span>`;
  if (/^\d+$/.test(token)) return `<span class="tok-num">${token}</span>`;
  if (OPERATORS.has(token)) return `<span class="tok-op">${escapeHtml(token)}</span>`;
  return token;
}

/**
 * data-active="7": a kiemelt (futó) sor. Sorvégi jegyzet: a sor után „ #> szöveg”; ez nem része a kódnak,
 * csak a dián jelenik meg pontozott vezetővonallal.
 */
for (const block of document.querySelectorAll("pre.code[data-minescript]")) {
  const active = Number(block.dataset.active || 0);
  const lines = block.textContent.replace(/^\n/, "").replace(/\s+$/, "").split("\n");
  block.innerHTML = lines
    .map((line, index) => {
      const [source, note] = line.split(" #> ");
      const indent = source.match(/^ */)[0];
      const body = source.slice(indent.length).split(" ").map(highlightToken).join(" ");
      const noteHtml = note ? `<span class="note">${note}</span>` : "";
      return `<span class="ln"${index + 1 === active ? " data-active" : ""}><span class="src">${indent}${body}</span>${noteHtml}</span>`;
    })
    .join("");
}

// ------------------------------------------------------------------ bányaszalag (munkapad PixelMap + robot-motion + lighting + effects pontos mása)
const STRIP_COLS = 20;
const STRIP_ROWS = 3;
const STRIP_TILE = 96;
const STRIP_CEILING = "wwdwwwddwwdwwwdwwwdd";
const STRIP_FLOOR = "dwwwdwwdwwwddwwwdwwd";
const STRIP_GOLD = new Set([3, 7, 11, 15, 18]);
const STRIP_STEP_MS = 460;
const STRIP_CELL_MS = 200;
const STRIP_JUMPS = 4;
const STRIP_WALK_FRAMES = 3;
const REACH_JITTER = [1, 0.7, 0.9, 0.6, 1.05, 0.8];

// Pixeles zseblámpa (components/scene/light-model.ts pontos mása).
const LIGHT_RES = 8;
const LIGHT_LEVELS = 5;
const MAX_DARKNESS = 0.7;
const LIGHT_GLOW = [
  [0.55, 0.2],
  [0.95, 0.5],
  [1.35, 0.75],
];
const BEAM_START = 0.3;
const BEAM_HALF = 0.3;
const BEAM_SPREAD = Math.tan((24 * Math.PI) / 180);
const BEAM_REACH = 7;
const BEAM_EDGE = 0.7;
const BEAM_EDGE_DARK = 0.5;
const WARM_REACH = 3.5;
const WARM_ALPHA = [0, 0.05, 0.08];

function renderMineLight(canvas, cols, rows, robotX, robotY) {
  const width = cols * LIGHT_RES;
  const height = rows * LIGHT_RES;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(width, height);
  const px = img.data;
  for (let py = 0; py < height; py++) {
    for (let pxx = 0; pxx < width; pxx++) {
      const x = (pxx + 0.5) / LIGHT_RES;
      const y = (py + 0.5) / LIGHT_RES;
      const dx = x - robotX;
      const dy = y - robotY;
      const dist = Math.hypot(dx, dy);
      const glow = LIGHT_GLOW.find(([r]) => dist <= r)?.[1] ?? 1;
      const along = dx - BEAM_START;
      let darkness = glow;
      let beamEdge = 2;
      if (along >= 0) {
        const edge = Math.abs(dy) / (BEAM_HALF + along * BEAM_SPREAD);
        if (edge <= 1) {
          beamEdge = edge;
          const fade = Math.min(1, Math.max(0, along / BEAM_REACH));
          const edgeDark = Math.min(1, Math.max(0, (edge - BEAM_EDGE) / (1 - BEAM_EDGE)));
          darkness = Math.min(glow, Math.min(1, fade + edgeDark * BEAM_EDGE_DARK));
        }
      }
      const at = (py * width + pxx) * 4;
      const level = Math.round(darkness * LIGHT_LEVELS);
      if (level > 0) {
        px[at] = 10;
        px[at + 1] = 5;
        px[at + 2] = 4;
        px[at + 3] = Math.round((level / LIGHT_LEVELS) * MAX_DARKNESS * 255);
      } else if (along >= 0 && beamEdge <= BEAM_EDGE) {
        const strength = 1 - along / WARM_REACH;
        const warm = strength <= 0 ? 0 : Math.ceil(strength * (WARM_ALPHA.length - 1));
        if (warm > 0) {
          px[at] = 240;
          px[at + 1] = 167;
          px[at + 2] = 0;
          px[at + 3] = Math.round(WARM_ALPHA[warm] * 255);
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function burstHtml(kind, x, y, delay = 0) {
  const pieces = kind === "gold" ? 9 : 6;
  const reach = kind === "gold" ? 0.75 : 0.55;
  const items = Array.from({ length: pieces }, (_, piece) => {
    const angle = (piece / pieces) * Math.PI * 2;
    const distance = reach * REACH_JITTER[piece % REACH_JITTER.length];
    const dx = (Math.cos(angle) * distance).toFixed(3);
    const dy = (Math.sin(angle) * distance).toFixed(3);
    return `<i class="fx-piece" data-kind="${kind}" data-tone="${piece % 3}" style="--dx:${dx};--dy:${dy};animation-delay:${delay}ms"></i>`;
  }).join("");
  return `<span class="fx-cell" style="--x:${x};--y:${y}">${items}</span>`;
}

function initMineStrip(strip) {
  const lightCols = 2 * STRIP_COLS + 1;
  const lightRows = 2 * STRIP_ROWS + 1;
  const rockCell = (ch) =>
    `<div class="mine-cell" style="background-image:url(${SPRITES}${ch === "w" ? "wall-unexplored" : "full_dirt"}.png)"></div>`;
  const ceilingHtml = Array.from({ length: STRIP_COLS }, (_, x) => rockCell(STRIP_CEILING[x])).join("");
  const tunnelHtml = Array.from({ length: STRIP_COLS }, (_, x) => {
    const tile = x === 0 ? "empty-dirt" : "full_dirt";
    const gold = STRIP_GOLD.has(x) ? `<b class="gold-sprite"></b>` : "";
    return `<div class="mine-cell" data-col="${x}" style="background-image:url(${SPRITES}${tile}.png)">${gold}</div>`;
  }).join("");
  const floorHtml = Array.from({ length: STRIP_COLS }, (_, x) => rockCell(STRIP_FLOOR[x])).join("");

  strip.setAttribute("aria-hidden", "true");
  strip.innerHTML = `
    ${ceilingHtml}${tunnelHtml}${floorHtml}
    <div class="mine-light-wrap">
      <canvas class="mine-light" style="width:${lightCols * STRIP_TILE}px;height:${lightRows * STRIP_TILE}px"></canvas>
    </div>
    <div class="mine-robot-wrap">
      <i class="robot" data-dir="e"></i>
    </div>
    <div class="mine-effects"></div>`;

  const lightCanvas = strip.querySelector(".mine-light");
  renderMineLight(lightCanvas, lightCols, STRIP_ROWS * 2 + 1, STRIP_COLS + 0.5, STRIP_ROWS + 0.5);

  const tunnelCells = [...strip.querySelectorAll(".mine-cell[data-col]")];
  const robotWrap = strip.querySelector(".mine-robot-wrap");
  const effectsEl = strip.querySelector(".mine-effects");

  let robotX = 0;
  let gold = new Set(STRIP_GOLD);
  let walkId = 0;

  function placeRobot(x, animate) {
    const dur = animate ? `${STRIP_CELL_MS}ms` : "0ms";
    const timing = `steps(${STRIP_JUMPS}, end)`;
    robotWrap.style.transitionDuration = dur;
    robotWrap.style.transitionTimingFunction = timing;
    robotWrap.style.transform = `translate(${x * STRIP_TILE}px, ${STRIP_TILE}px)`;

    lightCanvas.style.transitionDuration = dur;
    lightCanvas.style.transitionTimingFunction = timing;
    lightCanvas.style.transform = `translate(${(x - STRIP_COLS) * STRIP_TILE}px, ${(1 - STRIP_ROWS) * STRIP_TILE}px)`;

    const sprite = robotWrap.querySelector(".robot");
    if (animate) {
      walkId += 1;
      const fresh = sprite.cloneNode(true);
      fresh.style.animationName = "robot-walk";
      fresh.style.animationDuration = `${(STRIP_CELL_MS / STRIP_JUMPS) * STRIP_WALK_FRAMES}ms`;
      fresh.style.animationTimingFunction = "step-end";
      fresh.style.animationIterationCount = String(STRIP_JUMPS / STRIP_WALK_FRAMES);
      sprite.replaceWith(fresh);
    } else {
      sprite.style.animationName = "none";
    }
  }

  function resetStrip() {
    robotX = 0;
    gold = new Set(STRIP_GOLD);
    tunnelCells.forEach((cell, x) => {
      cell.style.backgroundImage = `url(${SPRITES}${x === 0 ? "empty-dirt" : "full_dirt"}.png)`;
      cell.innerHTML = STRIP_GOLD.has(x) ? `<b class="gold-sprite"></b>` : "";
    });
    effectsEl.innerHTML = "";
    placeRobot(0, false);
  }

  placeRobot(0, false);

  setInterval(() => {
    const slide = strip.closest(".slide");
    if (slide && !slide.classList.contains("is-active")) return;

    if (gold.has(robotX)) {
      // Megáll és kibányássza az aranyat (ugyanaz, mint a munkapad mine here)
      gold.delete(robotX);
      tunnelCells[robotX].innerHTML = "";
      placeRobot(robotX, false);
      effectsEl.innerHTML = `<span class="fx-cell fx-flash" style="--x:${robotX};--y:1"></span>${burstHtml("gold", robotX, 1)}`;
      return;
    }

    if (robotX >= STRIP_COLS - 1) {
      resetStrip();
      return;
    }

    robotX += 1;
    placeRobot(robotX, true);
    const enterX = robotX;
    setTimeout(() => {
      tunnelCells[enterX].style.backgroundImage = `url(${SPRITES}empty-dirt.png)`;
    }, STRIP_CELL_MS * 0.5);
    effectsEl.innerHTML = burstHtml("dirt", enterX, 1, STRIP_CELL_MS * 0.5);
  }, STRIP_STEP_MS);
}

for (const strip of document.querySelectorAll(".mine-strip")) {
  initMineStrip(strip);
}

// ------------------------------------------------------------------ csillagok és parázs
const STARS = [
  [4, 12, 0, 0.2],
  [9, 34, 1, 1.6],
  [15, 8, 0, 2.9],
  [21, 26, 0, 0.9],
  [27, 46, 0, 3.6],
  [32, 14, 1, 2.2],
  [38, 36, 0, 0.5],
  [44, 6, 0, 3.1],
  [49, 22, 0, 1.2],
  [55, 40, 1, 2.6],
  [61, 10, 0, 0.1],
  [66, 30, 0, 3.9],
  [72, 16, 0, 1.9],
  [77, 44, 0, 0.7],
  [83, 6, 1, 3.3],
  [88, 28, 0, 2.4],
  [93, 18, 0, 1.4],
  [97, 38, 0, 3.0],
];
const EMBERS = 22;

for (const sky of document.querySelectorAll("[data-sky]")) {
  const stars = STARS.map(
    ([x, y, big, delay]) =>
      `<i class="star"${big ? " data-big" : ""} style="left:${x}%;top:${y}%;animation-delay:${delay}s"></i>`,
  );
  const embers = Array.from({ length: EMBERS }, (_, index) => {
    const left = (index * 37) % 100;
    const drift = ((index * 53) % 120) - 60;
    const style = `left:${left}%;--drift:${drift}px;--dur:${6 + (index % 5)}s;--delay:${(index * 0.7) % 7}s`;
    return `<i class="ember" data-tone="${index % 3}" style="${style}"></i>`;
  });
  sky.insertAdjacentHTML("beforeend", stars.join("") + embers.join("") + `<i class="shooting-star"></i>`);
}

// ------------------------------------------------------------------ haladásjelző: egy mező diánként
// A robot úgy lép, mint a szimulátorban (components/pixel-map/robot.tsx): mezőnként 4 ugrás, a járás 3 képkockája
// ugrásonként vált, közben a mögötte lévő mezők kiásódnak. Lapozások között egy helyben áll.
const PROGRESS_CELL = 40;
const CELL_MS = 200;
const JUMPS_PER_CELL = 4;
const WALK_FRAMES = 3;
/** Egyszerre ugrásnál (pl. #12) se sétáljon túl sokáig. */
const MAX_WALK_MS = 1600;

const progress = document.querySelector(".progress");
const progressCells = slides.map((slide) => {
  const cell = document.createElement("i");
  cell.className = "progress-cell";
  if (slide.classList.contains("divider")) cell.dataset.gold = "";
  progress.append(cell);
  return cell;
});
const walker = document.createElement("span");
walker.className = "progress-robot";
walker.innerHTML = `<i class="robot" data-dir="e"></i>`;
progress.append(walker);
const walkerSprite = walker.firstElementChild;

let walkTimers = [];
let robotAt = 0;

function digUpTo(index) {
  progressCells.forEach((cell, i) => cell.toggleAttribute("data-dug", i <= index));
}

function walkTo(target, instant) {
  walkTimers.forEach(clearTimeout);
  walkTimers = [];
  const cells = Math.abs(target - robotAt);
  const from = robotAt;
  robotAt = target;
  walkerSprite.dataset.dir = target < from ? "w" : "e";
  if (instant || cells === 0) {
    walker.style.transition = "none";
    walker.style.translate = `${target * PROGRESS_CELL}px 0`;
    walker.removeAttribute("data-moving");
    digUpTo(target);
    return;
  }

  const duration = Math.min(cells * CELL_MS, MAX_WALK_MS);
  const jumps = cells * JUMPS_PER_CELL;
  walker.setAttribute("data-moving", "");
  walker.style.transition = `translate ${duration}ms steps(${jumps}, end)`;
  walker.style.translate = `${target * PROGRESS_CELL}px 0`;
  // A járás újraindul: ugrásonként egy képkocka, a ciklus annyiszor fut, ahány ugrás van.
  walkerSprite.style.animation = "none";
  void walkerSprite.offsetWidth;
  walkerSprite.style.animation = `robot-walk ${(duration / jumps) * WALK_FRAMES}ms step-end ${jumps / WALK_FRAMES}`;

  // Előre menet a mező akkor ásódik ki, amikor a robot közepe odaér; visszafelé a megérkezéskor töltődik vissza.
  if (target > from) {
    for (let step = 1; step <= cells; step++) {
      walkTimers.push(setTimeout(() => digUpTo(from + step), (duration * (step - 0.5)) / cells));
    }
  }
  walkTimers.push(
    setTimeout(() => {
      walker.removeAttribute("data-moving");
      walkerSprite.style.animation = "";
      digUpTo(target);
    }, duration),
  );
}

// ------------------------------------------------------------------ lapozás
const chapterLabel = document.querySelector("[data-chapter-label]");
const pageNumber = document.querySelector("[data-page]");
const pad = (n) => String(n).padStart(2, "0");

function show(index, direction = "forward", instant = false) {
  const next = Math.max(0, Math.min(slides.length - 1, index));
  if (next === current && slides[next].classList.contains("is-active")) return;
  slides[current].classList.remove("is-active");
  current = next;
  const slide = slides[current];
  stage.dataset.dir = direction;
  stage.dataset.chrome = slide.dataset.chrome === "off" ? "off" : "on";
  slide.classList.add("is-active");
  slide.querySelectorAll(".rise").forEach((el, i) => el.style.setProperty("--i", el.dataset.i ?? i));

  chapterLabel.textContent = slide.dataset.chapter ?? "";
  pageNumber.innerHTML = `<b>${pad(current + 1)}</b> / ${pad(slides.length)}`;
  walkTo(current, instant);

  history.replaceState(null, "", `#${current + 1}`);
  document.title = `${slide.dataset.title ?? "MineScript"} · MineScript`;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (NEXT_KEYS.has(event.key)) show(current + 1, "forward");
  else if (PREV_KEYS.has(event.key)) show(current - 1, "back");
  else if (FULLSCREEN_KEYS.has(event.key)) toggleFullscreen();
});

const startAt = Number(location.hash.slice(1)) - 1;
show(Number.isInteger(startAt) && startAt >= 0 ? startAt : 0, "forward", true);
