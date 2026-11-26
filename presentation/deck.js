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

// ------------------------------------------------------------------ bányaszalag (components/home/mine-strip.tsx mintájára)
const MINE_PATTERN = 12;
const MINE_REPEATS = 4;
const MINE_CEILING = "wwdwwwddwwdw";
const MINE_FLOOR = "dwwwdwwdwwwd";
const MINE_GOLD = [3, 8];

function mineTrack(tileAt, gold = []) {
  const cells = [];
  for (let repeat = 0; repeat < MINE_REPEATS; repeat++) {
    for (let column = 0; column < MINE_PATTERN; column++) {
      const shine = gold.includes(column) ? `<b class="gold-sprite"></b>` : "";
      cells.push(`<i style="background-image:url(${SPRITES}${tileAt(column)}.png)">${shine}</i>`);
    }
  }
  return `<div class="mine-track">${cells.join("")}</div>`;
}

for (const strip of document.querySelectorAll(".mine-strip")) {
  const rock = (pattern) => (column) => (pattern[column] === "w" ? "wall-unexplored" : "full_dirt");
  strip.setAttribute("aria-hidden", "true");
  strip.innerHTML = `
    ${mineTrack(rock(MINE_CEILING))}
    <div class="mine-tunnel">
      ${mineTrack(() => "empty-dirt")}
      <div class="mine-ahead">${mineTrack(() => "full_dirt", MINE_GOLD)}</div>
    </div>
    ${mineTrack(rock(MINE_FLOOR))}
    <div class="mine-shade"></div>
    <div class="mine-beam"></div>
    <i class="robot mine-robot" data-dir="e" data-walk></i>`;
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
