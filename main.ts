// Ash: Survive the Long Night — make.fun entry generator.
// Competition: best-survival-game-20261130-2200 (Make the best survival game).
// This file is the entrypoint. It generates a complete, self-contained,
// zero-network browser survival game (game/index.html) from scratch.
// No dependencies: only Node.js standard library + browser native APIs.
// Output is fully deterministic: fixed seed, no timestamps, no randomness
// outside the seeded generator, so two runs produce byte-identical files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(HERE, "game");
const OUT_FILE = path.join(OUT_DIR, "index.html");

// ---------------------------------------------------------------------------
// Step 1 of 6: deterministic world — fixed-seed RNG and world layout.
// The world is a forest clearing: trees give wood, rocks give stone, berry
// bushes give berries, tall grass gives fiber. Positions are rolled from a
// fixed seed so every build of the game is identical.
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261130);
const WORLD_W = 960;
const WORLD_H = 600;

function scatter(count, kind, margin, minGap) {
  const placed = [];
  let guard = 0;
  while (placed.length < count && guard < 4000) {
    guard += 1;
    const x = margin + rng() * (WORLD_W - margin * 2);
    const y = 130 + rng() * (WORLD_H - 130 - margin);
    let ok = true;
    for (const p of placed) {
      const dx = p.x - x, dy = p.y - y;
      if (dx * dx + dy * dy < minGap * minGap) { ok = false; break; }
    }
    if (ok) placed.push({ kind, x: Math.round(x), y: Math.round(y), amount: kind === "tree" ? 3 : kind === "rock" ? 3 : kind === "bush" ? 4 : 3 });
  }
  return placed;
}
const WORLD_SPOTS = [
  ...scatter(9, "tree", 50, 95),
  ...scatter(6, "rock", 50, 110),
  ...scatter(6, "bush", 50, 110),
  ...scatter(10, "grass", 46, 70),
];

// ---------------------------------------------------------------------------
// Step 2 of 6: page shell — CSS and HUD layout for the generated game.
// The game is one static HTML file: canvas + in-canvas HUD, no network.
// ---------------------------------------------------------------------------
const PAGE_CSS = [
  "html,body{margin:0;padding:0;background:#0b0f14;height:100%;overflow:hidden}",
  "body{display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}",
  "#wrap{position:relative;width:960px;height:600px;box-shadow:0 0 60px rgba(0,0,0,.8)}",
  "canvas{display:block;width:960px;height:600px;background:#1d2b1f;cursor:crosshair}",
  "#hint{position:fixed;left:50%;transform:translateX(-50%);bottom:8px;color:#8fa3b0;font-size:12px;letter-spacing:.4px;white-space:nowrap}",
].join("\n");

const PAGE_HEAD =
  "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n" +
  "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n" +
  "<title>Ash: Survive the Long Night</title>\n<style>\n" + PAGE_CSS + "\n</style>\n</head>\n" +
  "<body>\n<div id=\"wrap\"><canvas id=\"cv\" width=\"960\" height=\"600\"></canvas></div>\n" +
  "<div id=\"hint\">WASD / arrows move &nbsp;·&nbsp; click gather / strike &nbsp;·&nbsp; 1 campfire &nbsp; 2 spike wall &nbsp; 3 cook meal &nbsp;·&nbsp; E eat berry &nbsp; F eat meal &nbsp;·&nbsp; M mute</div>\n" +
  "<script>\n\"use strict\";\n";

// ---------------------------------------------------------------------------
// Step 3 of 6: the game itself — a complete survival game in one script.
// Wanderer Ash. 150-second day/night cycle. Health + hunger. 6-slot pack.
// Gather wood / stone / berries / fiber. Build campfire + spike wall.
// Cook meals. At night the gloomhounds come. Rain + thunder. All sound
// is synthesized live with WebAudio — no audio files, no network.
// ---------------------------------------------------------------------------
const GAME_JS = `
// ---- setup ---------------------------------------------------------------
var cv = document.getElementById("cv");
var ctx = cv.getContext("2d");
var W = 960, H = 600, DAY_LEN = 150;
var params = new URLSearchParams(location.search);
var SHOT = params.get("shot") === "1";
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
function lerp(a, b, t) { return a + (b - a) * t; }
function mulberry(seed) { var a = seed >>> 0; return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
var srng = mulberry(20261130);

// ---- state ---------------------------------------------------------------
var S = {
  day: 1, t: 8, over: false, won: false, muted: false,
  hp: 100, hunger: 100, score: 0, kills: 0, meals: 0,
  px: 480, py: 330, face: 1, moving: false, swing: 0, channel: 0, channelTarget: null,
  inv: [null, null, null, null, null, null],
  spots: ${JSON.stringify(WORLD_SPOTS)},
  builds: [], hounds: [], parts: [], floats: [], drops: [],
  rain: false, rainT: 0, drops: [], flash: 0, thunderIn: -1,
  spawnT: 4, msg: "Gather wood, stone, berries and fiber before dark.", msgT: 6,
  shake: 0, cooked: 0
};
if (SHOT) {
  // Staged scene for the entry screenshot: dusk, stocked pack, a campfire
  // and spike walls already built, one gloomhound closing in, rain falling.
  S.t = 128; S.hp = 82; S.hunger = 64; S.day = 1;
  S.inv = [{ k: "wood", n: 8 }, { k: "stone", n: 5 }, { k: "berry", n: 4 }, { k: "fiber", n: 6 }, { k: "meal", n: 1 }, null];
  S.builds = [
    { kind: "fire", x: 560, y: 300, hp: 999 },
    { kind: "spikes", x: 640, y: 380, hp: 60 },
    { kind: "spikes", x: 640, y: 300, hp: 60 }
  ];
  S.hounds = [{ x: 800, y: 340, hp: 30, spd: 46, atk: 0.6, hit: 0 }];
  S.rain = true; S.rainT = 30; S.msg = "Night is coming — the gloomhound hunts. Hold the fire line!";
  for (var rd = 0; rd < 70; rd++) S.drops.push({ x: srng() * 960, y: srng() * 600, v: 420 + srng() * 160 });
  S.px = 500; S.py = 330;
}
var ITEMS = {
  wood: { name: "Wood", color: "#b07a3e", icon: "🪵" },
  stone: { name: "Stone", color: "#9aa3ad", icon: "🪨" },
  berry: { name: "Berries", color: "#d64570", icon: "🫐" },
  fiber: { name: "Fiber", color: "#c9b458", icon: "🌾" },
  meal: { name: "Meal", color: "#e08a3c", icon: "🍲" }
};
var COST = { fire: { wood: 5, stone: 3 }, spikes: { wood: 4, fiber: 2 } };

// ---- audio: everything synthesized, zero files ----------------------------
var AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === "suspended") AC.resume();
  return AC;
}
function tone(freq, dur, type, vol, slide) {
  if (S.muted) return; var ac = audio(); if (!ac) return;
  var o = ac.createOscillator(), g = ac.createGain();
  o.type = type || "sine"; o.frequency.setValueAtTime(freq, ac.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), ac.currentTime + dur);
  g.gain.setValueAtTime(vol || 0.12, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
}
function noiseBurst(dur, freq, vol) {
  if (S.muted) return; var ac = audio(); if (!ac) return;
  var len = Math.floor(ac.sampleRate * dur);
  var buf = ac.createBuffer(1, len, ac.sampleRate);
  var d = buf.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  var src = ac.createBufferSource(); src.buffer = buf;
  var f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq || 800;
  var g = ac.createGain(); g.gain.value = vol || 0.2;
  src.connect(f); f.connect(g); g.connect(ac.destination); src.start();
}
function sfx(name) {
  if (name === "chop") { tone(180, 0.08, "square", 0.10, 90); noiseBurst(0.05, 1200, 0.08); }
  else if (name === "pick") { tone(520, 0.09, "sine", 0.12, 760); }
  else if (name === "eat") { tone(300, 0.12, "triangle", 0.12, 420); }
  else if (name === "cook") { noiseBurst(0.5, 2400, 0.10); tone(660, 0.2, "sine", 0.08, 880); }
  else if (name === "build") { tone(140, 0.15, "square", 0.12, 70); tone(220, 0.12, "square", 0.10, 110); }
  else if (name === "hurt") { tone(160, 0.25, "sawtooth", 0.16, 60); }
  else if (name === "hound") { tone(90, 0.7, "sawtooth", 0.10, 55); }
  else if (name === "die") { tone(220, 0.5, "sawtooth", 0.14, 40); }
  else if (name === "thunder") { noiseBurst(1.6, 220, 0.30); }
  else if (name === "win") { tone(523, 0.15, "sine", 0.12); setTimeout(function () { tone(659, 0.15, "sine", 0.12); }, 140); setTimeout(function () { tone(784, 0.3, "sine", 0.12); }, 280); }
}

// ---- inventory ------------------------------------------------------------
function countItem(k) { var n = 0; for (var i = 0; i < 6; i++) if (S.inv[i] && S.inv[i].k === k) n += S.inv[i].n; return n; }
function addItem(k, n) {
  for (var i = 0; i < 6; i++) if (S.inv[i] && S.inv[i].k === k) { S.inv[i].n += n; return true; }
  for (var j = 0; j < 6; j++) if (!S.inv[j]) { S.inv[j] = { k: k, n: n }; return true; }
  say("Pack is full!"); return false;
}
function takeItem(k, n) {
  var left = n;
  for (var i = 0; i < 6 && left > 0; i++) {
    if (S.inv[i] && S.inv[i].k === k) { var take = Math.min(left, S.inv[i].n); S.inv[i].n -= take; left -= take; if (S.inv[i].n <= 0) S.inv[i] = null; }
  }
  return left === 0;
}
function say(m) { S.msg = m; S.msgT = 5; }
function floatText(x, y, txt, color) { S.floats.push({ x: x, y: y, txt: txt, color: color || "#fff", life: 1.2 }); }
function burst(x, y, color, n) { for (var i = 0; i < (n || 10); i++) S.parts.push({ x: x, y: y, vx: (srng() - 0.5) * 140, vy: (srng() - 0.5) * 140 - 40, life: 0.5 + srng() * 0.4, color: color }); }

// ---- input ----------------------------------------------------------------
var keys = {};
var mouse = { x: 480, y: 300, down: false };
window.addEventListener("keydown", function (e) {
  keys[e.key.toLowerCase()] = true;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(e.key.toLowerCase()) >= 0) e.preventDefault();
  if (e.key === "1") tryBuild("fire");
  if (e.key === "2") tryBuild("spikes");
  if (e.key === "3") tryCook();
  if (e.key.toLowerCase() === "e") eatItem("berry", 16, 0);
  if (e.key.toLowerCase() === "f") eatItem("meal", 48, 12);
  if (e.key.toLowerCase() === "m") { S.muted = !S.muted; say(S.muted ? "Sound off." : "Sound on."); }
  if (e.key.toLowerCase() === "r" && S.over) resetGame();
});
window.addEventListener("keyup", function (e) { keys[e.key.toLowerCase()] = false; });
cv.addEventListener("mousemove", function (e) { var r = cv.getBoundingClientRect(); mouse.x = (e.clientX - r.left) * (W / r.width); mouse.y = (e.clientY - r.top) * (H / r.height); });
cv.addEventListener("mousedown", function (e) { audio(); mouse.down = true; actAt(mouse.x, mouse.y); });
window.addEventListener("mouseup", function () { mouse.down = false; });

function eatItem(k, hungerGain, hpGain) {
  if (countItem(k) <= 0) { say("No " + ITEMS[k].name.toLowerCase() + " in your pack."); return; }
  takeItem(k, 1); S.hunger = clamp(S.hunger + hungerGain, 0, 100); S.hp = clamp(S.hp + hpGain, 0, 100);
  sfx("eat"); floatText(S.px, S.py - 34, "+" + hungerGain + " food", "#9be28a");
}
function tryBuild(kind) {
  if (S.over) return;
  var c = COST[kind];
  for (var k in c) if (countItem(k) < c[k]) { say("Need " + c[k] + " " + ITEMS[k].name.toLowerCase() + " to build " + (kind === "fire" ? "a campfire" : "a spike wall") + "."); return; }
  for (var k2 in c) takeItem(k2, c[k2]);
  var bx = clamp(S.px + S.face * 56, 40, W - 40), by = clamp(S.py + 10, 120, H - 30);
  S.builds.push({ kind: kind, x: bx, y: by, hp: kind === "fire" ? 999 : 60 });
  sfx("build"); burst(bx, by, "#e8c37a", 14);
  say(kind === "fire" ? "Campfire built — light, warmth, and a place to cook." : "Spike wall raised — hounds will bleed on it.");
}
function tryCook() {
  if (S.over) return;
  var nearFire = false;
  for (var i = 0; i < S.builds.length; i++) if (S.builds[i].kind === "fire" && dist(S.px, S.py, S.builds[i].x, S.builds[i].y) < 110) nearFire = true;
  if (!nearFire) { say("Cook at a campfire — build one first (key 1)."); return; }
  if (countItem("berry") < 2) { say("Cooking needs 2 berries."); return; }
  takeItem("berry", 2); addItem("meal", 1); S.cooked += 1; S.meals += 1;
  sfx("cook"); floatText(S.px, S.py - 34, "Cooked a meal!", "#e8a34c");
  say("Meal cooked. Press F to eat it (+48 food, +12 health).");
}
function actAt(mx, my) {
  if (S.over) return;
  var best = null, bestD = 1e9;
  for (var i = 0; i < S.hounds.length; i++) { var d = dist(mx, my, S.hounds[i].x, S.hounds[i].y); if (d < 46 && d < bestD) { best = { type: "hound", o: S.hounds[i] }; bestD = d; } }
  if (best) {
    S.swing = 0.25; S.face = mx >= S.px ? 1 : -1;
    best.o.hp -= 12; best.o.hit = 0.3; sfx("chop"); burst(best.o.x, best.o.y, "#c0392b", 8);
    floatText(best.o.x, best.o.y - 26, "-12", "#ff8a7a");
    if (best.o.hp <= 0) {
      var idx = S.hounds.indexOf(best.o); if (idx >= 0) S.hounds.splice(idx, 1);
      S.kills += 1; addItem("fiber", 2); sfx("die"); burst(best.o.x, best.o.y, "#7a5cff", 18);
      say("Gloomhound down! It dropped fiber.");
    }
    return;
  }
  var bs = null, bd = 1e9;
  for (var j = 0; j < S.spots.length; j++) { var sp = S.spots[j]; if (sp.amount <= 0) continue; var dd = dist(mx, my, sp.x, sp.y); if (dd < 52 && dd < bd) { bs = sp; bd = dd; } }
  if (bs) { S.channelTarget = bs; S.channel = 0; return; }
  S.channelTarget = null;
}

// ---- time, weather, survival ---------------------------------------------
function phase() { var t = S.t; if (t < 90) return "day"; if (t < 110) return "dusk"; if (t < 145) return "night"; return "dawn"; }
function nearFire() { for (var i = 0; i < S.builds.length; i++) if (S.builds[i].kind === "fire" && dist(S.px, S.py, S.builds[i].x, S.builds[i].y) < 110) return true; return false; }
function update(dt) {
  if (S.over) return;
  S.t += dt;
  if (S.t >= DAY_LEN) { S.t -= DAY_LEN; S.day += 1; S.spawnT = 2; say("Day " + S.day + " — you survived the night."); sfx("win"); }
  var ph = phase();
  S.hunger = clamp(S.hunger - dt * 0.55, 0, 100);
  if (S.hunger <= 0) S.hp = clamp(S.hp - dt * 2.2, 0, 100);
  if (nearFire() && S.hp < 100) S.hp = clamp(S.hp + dt * 1.2, 0, 100);
  if (S.hp <= 0) { S.over = true; S.won = false; sfx("die"); return; }
  if (S.day > 3 && ph === "day") { S.over = true; S.won = true; sfx("win"); return; }
  // movement
  var vx = 0, vy = 0;
  if (keys["w"] || keys["arrowup"]) vy -= 1;
  if (keys["s"] || keys["arrowdown"]) vy += 1;
  if (keys["a"] || keys["arrowleft"]) { vx -= 1; S.face = -1; }
  if (keys["d"] || keys["arrowright"]) { vx += 1; S.face = 1; }
  S.moving = (vx !== 0 || vy !== 0);
  if (S.moving) { var len = Math.sqrt(vx * vx + vy * vy); S.px = clamp(S.px + (vx / len) * 150 * dt, 24, W - 24); S.py = clamp(S.py + (vy / len) * 150 * dt, 110, H - 24); }
  if (S.swing > 0) S.swing -= dt;
  // gathering channel
  if (S.channelTarget) {
    var tg = S.channelTarget;
    if (tg.amount <= 0 || dist(S.px, S.py, tg.x, tg.y) > 110) { S.channelTarget = null; S.channel = 0; }
    else {
      S.channel += dt;
      if (S.channel >= 0.6) {
        var kind = tg.kind === "tree" ? "wood" : tg.kind === "rock" ? "stone" : tg.kind === "bush" ? "berry" : "fiber";
        tg.amount -= 1; S.channel = 0; S.channelTarget = null;
        if (addItem(kind, 1)) { floatText(tg.x, tg.y - 30, "+1 " + ITEMS[kind].name, ITEMS[kind].color); burst(tg.x, tg.y, ITEMS[kind].color, 8); sfx(tg.kind === "tree" || tg.kind === "rock" ? "chop" : "pick"); }
        if (tg.amount <= 0) { tg.regrow = 25; }
      }
    }
  }
  for (var i = 0; i < S.spots.length; i++) { var sp = S.spots[i]; if (sp.amount <= 0 && sp.regrow !== undefined) { sp.regrow -= dt; if (sp.regrow <= 0) { sp.amount = sp.kind === "bush" ? 4 : 3; delete sp.regrow; } } }
  // rain + thunder
  if (!S.rain && srng() < dt * 0.012 && ph !== "night") { S.rain = true; S.rainT = 14 + srng() * 14; say("Rain moves in. Thunder follows."); }
  if (S.rain) {
    S.rainT -= dt;
    if (S.drops.length < 90 && Math.random() < 0.6) S.drops.push({ x: Math.random() * W, y: -10, v: 420 + Math.random() * 160 });
    if (S.flash <= 0 && Math.random() < dt * 0.12) { S.flash = 0.18; S.thunderIn = 0.5 + Math.random() * 1.2; }
    if (S.rainT <= 0) { S.rain = false; S.drops = []; }
  }
  if (S.thunderIn > 0) { S.thunderIn -= dt; if (S.thunderIn <= 0) { sfx("thunder"); S.shake = 5; } }
  if (S.flash > 0) S.flash -= dt;
  for (var d = 0; d < S.drops.length; d++) { S.drops[d].y += S.drops[d].v * dt; S.drops[d].x += 60 * dt; if (S.drops[d].y > H) { S.drops.splice(d, 1); d--; } }
  // hounds at night
  if (ph === "night" || ph === "dusk") {
    S.spawnT -= dt;
    if (S.spawnT <= 0 && S.hounds.length < 1 + Math.floor(S.day / 2)) {
      var edge = srng() < 0.5 ? 30 : W - 30;
      S.hounds.push({ x: edge, y: 140 + srng() * (H - 180), hp: 30, spd: 42 + S.day * 4, atk: 0, hit: 0 });
      S.spawnT = 9 + srng() * 6; sfx("hound"); say("A gloomhound stalks out of the dark!");
    }
  }
  for (var h = 0; h < S.hounds.length; h++) {
    var hd = S.hounds[h];
    if (hd.hit > 0) hd.hit -= dt;
    var dx = S.px - hd.x, dy = S.py - hd.y, dd = Math.sqrt(dx * dx + dy * dy) || 1;
    var scared = nearFire() && dd < 130;
    var sp2 = scared ? -hd.spd * 0.5 : hd.spd;
    hd.x += (dx / dd) * sp2 * dt; hd.y += (dy / dd) * sp2 * dt;
    // spike walls bleed hounds that touch them
    for (var b = 0; b < S.builds.length; b++) {
      var bd2 = S.builds[b];
      if (bd2.kind === "spikes" && dist(hd.x, hd.y, bd2.x, bd2.y) < 44) {
        hd.hp -= 22 * dt; hd.x -= (dx / dd) * 60 * dt; hd.y -= (dy / dd) * 60 * dt;
        if (Math.random() < dt * 6) burst(hd.x, hd.y, "#c0392b", 3);
      }
    }
    if (hd.hp <= 0) { S.hounds.splice(h, 1); h--; S.kills += 1; addItem("fiber", 2); sfx("die"); burst(hd.x, hd.y, "#7a5cff", 18); say("A gloomhound died on your spikes! +2 fiber."); continue; }
    if (dd < 34) {
      hd.atk -= dt;
      if (hd.atk <= 0) { S.hp = clamp(S.hp - 9, 0, 100); hd.atk = 0.9; sfx("hurt"); S.shake = 6; floatText(S.px, S.py - 34, "-9 HP", "#ff6a5a"); if (S.hp <= 0) { S.over = true; sfx("die"); } }
    }
  }
  // particles + floats
  for (var p = 0; p < S.parts.length; p++) { var pt = S.parts[p]; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 120 * dt; pt.life -= dt; if (pt.life <= 0) { S.parts.splice(p, 1); p--; } }
  for (var f = 0; f < S.floats.length; f++) { S.floats[f].y -= 26 * dt; S.floats[f].life -= dt; if (S.floats[f].life <= 0) { S.floats.splice(f, 1); f--; } }
  if (S.msgT > 0) S.msgT -= dt;
  if (S.shake > 0) S.shake -= dt * 14;
}

// ---- render ---------------------------------------------------------------
function skyColors() {
  var t = S.t, ph = phase();
  if (ph === "day") return { top: "#7ec8e3", bot: "#cfeeda", ground: "#4a7c43", dark: 0 };
  if (ph === "dusk") { var k = (t - 90) / 20; return { top: "#3a3f6e", bot: "#e08a5a", ground: "#3d5c36", dark: 0.25 + k * 0.2 }; }
  if (ph === "night") return { top: "#0a0e24", bot: "#1b2340", ground: "#2c4429", dark: 0.55 };
  var k2 = (t - 145) / 5; return { top: "#2c3a5e", bot: "#e8b06a", ground: "#3a5a34", dark: 0.55 - k2 * 0.55 };
}
function drawSpot(sp) {
  var x = sp.x, y = sp.y;
  if (sp.kind === "tree") {
    ctx.fillStyle = "#5d3a1a"; ctx.fillRect(x - 4, y - 6, 8, 26);
    ctx.fillStyle = sp.amount > 0 ? "#2f6b2a" : "#4a5d3a";
    ctx.beginPath(); ctx.moveTo(x, y - 52); ctx.lineTo(x - 24, y - 8); ctx.lineTo(x + 24, y - 8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x, y - 66); ctx.lineTo(x - 17, y - 30); ctx.lineTo(x + 17, y - 30); ctx.closePath(); ctx.fill();
    if (sp.amount <= 0) { ctx.fillStyle = "#d8cfae"; ctx.font = "11px sans-serif"; ctx.fillText("regrowing…", x - 26, y + 34); }
  } else if (sp.kind === "rock") {
    ctx.fillStyle = sp.amount > 0 ? "#8b95a1" : "#6b7280";
    ctx.beginPath(); ctx.moveTo(x - 22, y + 8); ctx.lineTo(x - 14, y - 16); ctx.lineTo(x + 8, y - 20); ctx.lineTo(x + 22, y + 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.25)"; ctx.beginPath(); ctx.moveTo(x - 12, y - 12); ctx.lineTo(x - 2, y - 16); ctx.lineTo(x + 4, y - 6); ctx.lineTo(x - 8, y - 4); ctx.closePath(); ctx.fill();
  } else if (sp.kind === "bush") {
    ctx.fillStyle = sp.amount > 0 ? "#2e7d32" : "#4c6b41";
    ctx.beginPath(); ctx.arc(x - 12, y, 14, 0, 7); ctx.arc(x + 10, y - 2, 13, 0, 7); ctx.arc(x, y - 10, 14, 0, 7); ctx.fill();
    if (sp.amount > 0) { ctx.fillStyle = "#d64570"; for (var i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(x - 16 + i * 8, y - 8 + (i % 2) * 8, 3.4, 0, 7); ctx.fill(); } }
  } else {
    ctx.strokeStyle = sp.amount > 0 ? "#c9b458" : "#7a7448"; ctx.lineWidth = 2;
    for (var j = -1; j <= 1; j++) { ctx.beginPath(); ctx.moveTo(x + j * 9, y + 8); ctx.quadraticCurveTo(x + j * 9 - 4, y - 12, x + j * 9 + 5, y - 20); ctx.stroke(); }
  }
}
function drawHound(hd) {
  ctx.save(); ctx.translate(hd.x, hd.y);
  ctx.fillStyle = hd.hit > 0 ? "#8a7bff" : "#1c1426";
  ctx.beginPath(); ctx.ellipse(0, 0, 26, 14, 0, 0, 7); ctx.fill();
  var dir = S.px >= hd.x ? 1 : -1;
  ctx.beginPath(); ctx.arc(20 * dir, -10, 11, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(14 * dir, -20); ctx.lineTo(18 * dir, -30); ctx.lineTo(24 * dir, -19); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ff3b30";
  ctx.beginPath(); ctx.arc(24 * dir, -12, 2.6, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(16 * dir, -12, 2.6, 0, 7); ctx.fill();
  ctx.strokeStyle = "#1c1426"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-18, 8); ctx.lineTo(-26, 22); ctx.moveTo(-6, 10); ctx.lineTo(-8, 24); ctx.moveTo(8, 10); ctx.lineTo(10, 24); ctx.moveTo(20, 8); ctx.lineTo(28, 22); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-24, -4); ctx.quadraticCurveTo(-38, -14, -30, -24); ctx.stroke();
  ctx.restore();
  if (hd.hp < 30) { ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(hd.x - 20, hd.y - 40, 40, 5); ctx.fillStyle = "#e33"; ctx.fillRect(hd.x - 20, hd.y - 40, 40 * (hd.hp / 30), 5); }
}
function drawPlayer() {
  var x = S.px, y = S.py, bob = S.moving ? Math.sin(Date.now() / 90) * 2 : 0;
  ctx.save(); ctx.translate(x, y + bob);
  ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.ellipse(0, 22, 18, 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = "#7a4a21"; ctx.fillRect(-3, 6, 6, 16);
  ctx.fillStyle = "#8a5a2e"; ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(-15, 12); ctx.lineTo(15, 12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#c9a06a"; ctx.beginPath(); ctx.arc(0, -24, 8, 0, 7); ctx.fill();
  ctx.fillStyle = "#5d3a1a"; ctx.beginPath(); ctx.arc(0, -26, 8.5, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "#e8c37a"; ctx.fillRect(-11, -14, 4, 10); ctx.fillRect(7, -14, 4, 10);
  if (S.swing > 0) {
    ctx.strokeStyle = "#e8e8e8"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(S.face * 10, -8); ctx.lineTo(S.face * 34, -26 - S.swing * 40); ctx.stroke();
  }
  ctx.restore();
  if (S.channelTarget) {
    var ct = S.channelTarget, pct = S.channel / 0.6;
    ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(ct.x - 22, ct.y - 66, 44, 7);
    ctx.fillStyle = "#ffd54a"; ctx.fillRect(ct.x - 21, ct.y - 65, 42 * pct, 5);
  }
}
function drawBuild(bd) {
  if (bd.kind === "fire") {
    var fl = 0.8 + Math.sin(Date.now() / 130) * 0.2;
    var g = ctx.createRadialGradient(bd.x, bd.y - 10, 6, bd.x, bd.y - 10, 110 * fl);
    g.addColorStop(0, "rgba(255,180,60,.55)"); g.addColorStop(1, "rgba(255,120,20,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bd.x, bd.y - 10, 110 * fl, 0, 7); ctx.fill();
    ctx.fillStyle = "#6b4a2a";
    ctx.beginPath(); ctx.moveTo(bd.x - 20, bd.y + 8); ctx.lineTo(bd.x + 20, bd.y - 4); ctx.lineTo(bd.x + 16, bd.y + 2); ctx.lineTo(bd.x - 16, bd.y + 12); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(bd.x - 18, bd.y - 2); ctx.lineTo(bd.x + 18, bd.y + 8); ctx.lineTo(bd.x + 14, bd.y + 12); ctx.lineTo(bd.x - 14, bd.y + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ff9d2e"; ctx.beginPath(); ctx.moveTo(bd.x, bd.y - 34 * fl); ctx.quadraticCurveTo(bd.x + 12, bd.y - 12, bd.x, bd.y); ctx.quadraticCurveTo(bd.x - 12, bd.y - 12, bd.x, bd.y - 34 * fl); ctx.fill();
    ctx.fillStyle = "#ffe08a"; ctx.beginPath(); ctx.moveTo(bd.x, bd.y - 20 * fl); ctx.quadraticCurveTo(bd.x + 7, bd.y - 6, bd.x, bd.y); ctx.quadraticCurveTo(bd.x - 7, bd.y - 6, bd.x, bd.y - 20 * fl); ctx.fill();
    ctx.fillStyle = "#8b95a1";
    for (var i = 0; i < 6; i++) { var a = (i / 6) * Math.PI * 2; ctx.beginPath(); ctx.arc(bd.x + Math.cos(a) * 24, bd.y + Math.sin(a) * 8 + 4, 5, 0, 7); ctx.fill(); }
  } else {
    ctx.fillStyle = "#8a5a2e";
    for (var j = -1; j <= 1; j++) {
      ctx.beginPath(); ctx.moveTo(bd.x + j * 16 - 8, bd.y + 12); ctx.lineTo(bd.x + j * 16, bd.y - 26); ctx.lineTo(bd.x + j * 16 + 8, bd.y + 12); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "#6b4423"; ctx.fillRect(bd.x - 30, bd.y + 8, 60, 6);
    if (bd.hp < 60) { ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(bd.x - 26, bd.y - 36, 52, 5); ctx.fillStyle = "#e33"; ctx.fillRect(bd.x - 26, bd.y - 36, 52 * (bd.hp / 60), 5); }
  }
}
function drawPackIcon(k, x, y) {
  if (k === "wood") { ctx.fillStyle = "#b07a3e"; ctx.fillRect(x - 9, y - 3, 18, 7); ctx.fillStyle = "#8a5a2e"; ctx.fillRect(x - 9, y - 3, 4, 7); }
  else if (k === "stone") { ctx.fillStyle = "#9aa3ad"; ctx.beginPath(); ctx.moveTo(x - 9, y + 5); ctx.lineTo(x - 5, y - 7); ctx.lineTo(x + 6, y - 7); ctx.lineTo(x + 9, y + 5); ctx.closePath(); ctx.fill(); }
  else if (k === "berry") { ctx.fillStyle = "#d64570"; ctx.beginPath(); ctx.arc(x - 5, y - 2, 4, 0, 7); ctx.arc(x + 5, y - 2, 4, 0, 7); ctx.arc(x, y - 7, 4, 0, 7); ctx.fill(); }
  else if (k === "fiber") { ctx.strokeStyle = "#c9b458"; ctx.lineWidth = 2; for (var q = -1; q <= 1; q++) { ctx.beginPath(); ctx.moveTo(x + q * 6, y + 6); ctx.quadraticCurveTo(x + q * 6 - 3, y - 6, x + q * 6 + 3, y - 8); ctx.stroke(); } }
  else { ctx.fillStyle = "#e08a3c"; ctx.beginPath(); ctx.arc(x, y + 1, 8, 0, Math.PI); ctx.fill(); ctx.fillRect(x - 8, y - 1, 16, 3); }
}
function drawHUD() {
  var sky = skyColors();
  ctx.fillStyle = "rgba(8,12,18,.78)"; ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = "#e8e4d8"; ctx.font = "bold 17px sans-serif";
  ctx.fillText("ASH — Survive the Long Night", 14, 24);
  ctx.font = "12px sans-serif"; ctx.fillStyle = "#9fb3c0";
  var ph = phase();
  var clock = "Day " + S.day + " · " + ph.toUpperCase() + " · " + Math.floor(S.t) + "s / " + DAY_LEN + "s · Survive 3 days";
  ctx.fillText(clock, 14, 44);
  // sun / moon dial
  var cx = 430, cy = 30, frac = S.t / DAY_LEN;
  ctx.strokeStyle = "#5a6b7a"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 20, Math.PI, 0); ctx.stroke();
  var ang = Math.PI + frac * Math.PI;
  var sx = cx + Math.cos(ang) * 20, sy = cy + Math.sin(ang) * 20;
  ctx.fillStyle = ph === "night" ? "#e8e8f0" : "#ffd54a";
  ctx.beginPath(); ctx.arc(sx, sy, 7, 0, 7); ctx.fill();
  // health + hunger bars
  function bar(x, y, w, label, val, color) {
    ctx.fillStyle = "#222c38"; ctx.fillRect(x, y, w, 13);
    ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(val, 0, 100) / 100, 13);
    ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, 13);
    ctx.fillStyle = "#fff"; ctx.font = "bold 11px sans-serif"; ctx.fillText(label + " " + Math.round(val), x + 5, y + 10);
  }
  bar(560, 14, 180, "❤ HP", S.hp, S.hp > 30 ? "#4caf50" : "#e53935");
  bar(560, 34, 180, "🍖 Food", S.hunger, S.hunger > 30 ? "#ff9800" : "#e53935");
  ctx.fillStyle = "#c9b458"; ctx.font = "bold 12px sans-serif";
  ctx.fillText("☠ Slain: " + S.kills, 780, 24);
  ctx.fillText("🍲 Cooked: " + S.cooked, 780, 44);
  // backpack: 6 slots
  ctx.fillStyle = "rgba(8,12,18,.78)"; ctx.fillRect(0, H - 58, W, 58);
  ctx.fillStyle = "#e8e4d8"; ctx.font = "bold 12px sans-serif"; ctx.fillText("PACK", 14, H - 36);
  for (var i = 0; i < 6; i++) {
    var sx2 = 70 + i * 62;
    ctx.fillStyle = "rgba(255,255,255,.10)"; ctx.fillRect(sx2, H - 50, 54, 42);
    ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.strokeRect(sx2, H - 50, 54, 42);
    var it = S.inv[i];
    if (it) {
      ctx.fillStyle = "#cfe0ea"; ctx.font = "10px sans-serif"; ctx.fillText(ITEMS[it.k].name, sx2 + 4, H - 38);
      drawPackIcon(it.k, sx2 + 13, H - 24);
      ctx.fillStyle = "#fff"; ctx.font = "bold 13px sans-serif"; ctx.fillText("x" + it.n, sx2 + 30, H - 18);
    } else { ctx.fillStyle = "#5a6b7a"; ctx.font = "10px sans-serif"; ctx.fillText("empty", sx2 + 12, H - 22); }
  }
  // build menu
  ctx.fillStyle = "rgba(8,12,18,.78)"; ctx.fillRect(W - 218, 76, 206, 96);
  ctx.fillStyle = "#e8e4d8"; ctx.font = "bold 12px sans-serif"; ctx.fillText("BUILD  (wood / stone / fiber)", W - 208, 94);
  ctx.font = "12px sans-serif";
  ctx.fillStyle = countItem("wood") >= 5 && countItem("stone") >= 3 ? "#9be28a" : "#8fa3b0";
  ctx.fillText("[1] 🔥 Campfire  5W+3S  (" + countItem("wood") + "/" + countItem("stone") + ")", W - 208, 114);
  ctx.fillStyle = countItem("wood") >= 4 && countItem("fiber") >= 2 ? "#9be28a" : "#8fa3b0";
  ctx.fillText("[2] 🗡 Spike wall  4W+2F", W - 208, 134);
  ctx.fillStyle = countItem("berry") >= 2 ? "#9be28a" : "#8fa3b0";
  ctx.fillText("[3] 🍲 Cook meal  2 berries", W - 208, 154);
  if (S.msgT > 0) {
    ctx.fillStyle = "rgba(8,12,18,.85)"; var mw = ctx.measureText(S.msg).width + 24;
    ctx.fillRect((W - mw) / 2, 74, mw, 26);
    ctx.fillStyle = "#ffe08a"; ctx.font = "13px sans-serif"; ctx.fillText(S.msg, (W - mw) / 2 + 12, 92);
  }
}
function render() {
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
  var sky = skyColors();
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, sky.top); g.addColorStop(0.55, sky.bot); g.addColorStop(0.551, sky.ground); g.addColorStop(1, "#33502e");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // stars at night
  if (phase() === "night" || phase() === "dusk") {
    ctx.fillStyle = "#fff";
    for (var i = 0; i < 40; i++) { var sx = (i * 137) % W, sy = (i * 89) % 120; ctx.globalAlpha = 0.4 + ((i * 7) % 10) / 16; ctx.fillRect(sx, sy, 2, 2); }
    ctx.globalAlpha = 1;
  }
  // moon
  if (phase() === "night") { ctx.fillStyle = "#e8e8f0"; ctx.beginPath(); ctx.arc(820, 80, 22, 0, 7); ctx.fill(); ctx.fillStyle = "#c9c9d8"; ctx.beginPath(); ctx.arc(812, 74, 5, 0, 7); ctx.arc(828, 86, 4, 0, 7); ctx.fill(); }
  // ground texture
  ctx.fillStyle = "rgba(0,0,0,.12)";
  for (var t = 0; t < 26; t++) { var gx = (t * 173) % W, gy = 130 + ((t * 97) % 440); ctx.beginPath(); ctx.ellipse(gx, gy, 26, 7, 0, 0, 7); ctx.fill(); }
  var all = [];
  for (var a = 0; a < S.spots.length; a++) all.push({ y: S.spots[a].y, f: function (sp) { return function () { drawSpot(sp); }; }(S.spots[a]) });
  for (var b = 0; b < S.builds.length; b++) all.push({ y: S.builds[b].y, f: function (bd) { return function () { drawBuild(bd); }; }(S.builds[b]) });
  for (var h = 0; h < S.hounds.length; h++) all.push({ y: S.hounds[h].y, f: function (hd) { return function () { drawHound(hd); }; }(S.hounds[h]) });
  all.push({ y: S.py, f: drawPlayer });
  all.sort(function (p, q) { return p.y - q.y; });
  for (var k = 0; k < all.length; k++) all[k].f();
  // particles + floats
  for (var p = 0; p < S.parts.length; p++) { var pt = S.parts[p]; ctx.globalAlpha = clamp(pt.life * 2, 0, 1); ctx.fillStyle = pt.color; ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4); }
  ctx.globalAlpha = 1;
  ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center";
  for (var f = 0; f < S.floats.length; f++) { var fl = S.floats[f]; ctx.globalAlpha = clamp(fl.life, 0, 1); ctx.fillStyle = fl.color; ctx.fillText(fl.txt, fl.x, fl.y); }
  ctx.globalAlpha = 1; ctx.textAlign = "left";
  // night darkness (fire light cuts through: drawn as a hole is complex, so
  // darkness is moderate and the fire glow is drawn additively above it)
  if (sky.dark > 0) { ctx.fillStyle = "rgba(4,6,18," + sky.dark + ")"; ctx.fillRect(0, 0, W, H); }
  if (S.flash > 0) { ctx.fillStyle = "rgba(255,255,230," + (S.flash * 2.4) + ")"; ctx.fillRect(0, 0, W, H); }
  // rain on top of the darkness so the streaks stay visible at night
  if (S.rain) {
    ctx.strokeStyle = "rgba(180,200,230,.7)"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (var d = 0; d < S.drops.length; d++) { ctx.moveTo(S.drops[d].x, S.drops[d].y); ctx.lineTo(S.drops[d].x - 6, S.drops[d].y + 14); }
    ctx.stroke();
  }
  drawHUD();
  if (S.over) {
    ctx.fillStyle = "rgba(4,6,12,.82)"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = S.won ? "#ffd54a" : "#ff6a5a"; ctx.font = "bold 44px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(S.won ? "YOU SURVIVED!" : "THE NIGHT TOOK ASH", W / 2, H / 2 - 40);
    ctx.fillStyle = "#e8e4d8"; ctx.font = "18px sans-serif";
    ctx.fillText(S.won ? "Three dawns. The fire never went out." : "Days survived: " + (S.day - 1) + "  ·  Hounds slain: " + S.kills + "  ·  Meals cooked: " + S.cooked, W / 2, H / 2 + 4);
    ctx.fillStyle = "#9fb3c0"; ctx.font = "15px sans-serif";
    ctx.fillText("Press R to wander again.", W / 2, H / 2 + 40);
    ctx.textAlign = "left";
  }
  ctx.restore();
}
function resetGame() {
  var keepMuted = S.muted;
  S.day = 1; S.t = 8; S.over = false; S.won = false; S.hp = 100; S.hunger = 100; S.kills = 0; S.cooked = 0; S.meals = 0;
  S.px = 480; S.py = 330; S.inv = [null, null, null, null, null, null]; S.builds = []; S.hounds = [];
  S.parts = []; S.floats = []; S.drops = []; S.rain = false; S.flash = 0; S.spawnT = 4; S.muted = keepMuted;
  for (var i = 0; i < S.spots.length; i++) { S.spots[i].amount = S.spots[i].kind === "tree" ? 3 : S.spots[i].kind === "rock" ? 3 : S.spots[i].kind === "bush" ? 4 : 3; delete S.spots[i].regrow; }
  say("A new dawn. Gather before dark.");
}
var last = 0;
function frame(ts) {
  var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
  last = ts;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
`;
const PAGE_TAIL = "\n</script>\n</body>\n</html>\n";

// ---------------------------------------------------------------------------
// Step 4 of 6: assemble the single-file game from the shell + game script.
// ---------------------------------------------------------------------------
const html = PAGE_HEAD + GAME_JS + PAGE_TAIL;

// ---------------------------------------------------------------------------
// Step 5 of 6: write the game file. Only the CONTENTS of the output
// directory are cleared — the directory itself is never deleted — then the
// fresh file is written and made writable again for the sandbox.
// ---------------------------------------------------------------------------
fs.mkdirSync(OUT_DIR, { recursive: true });
for (const name of fs.readdirSync(OUT_DIR)) {
  const p = path.join(OUT_DIR, name);
  fs.rmSync(p, { recursive: true, force: true });
}
fs.writeFileSync(OUT_FILE, html, "utf8");
fs.chmodSync(OUT_FILE, 0o644);

// ---------------------------------------------------------------------------
// Step 6 of 6: verify — report size and a content checksum so a second run
// can prove byte-identical output.
// ---------------------------------------------------------------------------
const crypto = await import("node:crypto");
const sum = crypto.createHash("sha256").update(html, "utf8").digest("hex");
console.log("Step 1/6: world generated — " + WORLD_SPOTS.length + " resource spots (seeded, deterministic).");
console.log("Step 2/6: page shell built — single-file HTML, zero network requests.");
console.log("Step 3/6: game script built — 150s day/night, HP+hunger, 6-slot pack, gather/build/cook, gloomhounds, rain+thunder, WebAudio SFX.");
console.log("Step 4/6: assembled index.html.");
console.log("Step 5/6: wrote " + OUT_FILE + " (" + Buffer.byteLength(html, "utf8") + " bytes).");
console.log("Step 6/6: verified sha256=" + sum);
