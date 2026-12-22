#!/usr/bin/env node

import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { loadManifest, readJson, syncManifest, transitionManifest } from "./cli.mjs";

const FACTORY_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.dirname(FACTORY_DIR);
const CONFIG_PATH = path.join(FACTORY_DIR, "config.json");
const require = createRequire(import.meta.url);

function resolveProjectPath(value) {
  return path.isAbsolute(value) ? value : path.join(ROOT_DIR, value);
}

const HARD_SIGN_WORDS = [
  [/(?:фото)?съ[её]мка(?![а-яё])/giu, "фотосессия"],
  [/(?:фото)?съ[её]мки(?![а-яё])/giu, "фотосессии"],
  [/(?:фото)?съ[её]мке(?![а-яё])/giu, "фотосессии"],
  [/(?:фото)?съ[её]мку(?![а-яё])/giu, "фотосессию"],
  [/(?:фото)?съ[её]мкой(?![а-яё])/giu, "фотосессией"],
  [/видеосъ[её]мка(?![а-яё])/giu, "видеосессия"],
  [/видеосъ[её]мки(?![а-яё])/giu, "видеосессии"],
  [/съ[её]мочн([а-яё]+)/giu, "студийн$1"],
  [/объ[её]мн(ый|ого|ому|ым|ом|ая|ой|ую|ое|ые|ых|ыми)(?![а-яё])/giu, "скульптурн$1"],
  [/объ[её]м(а|у|ом|е)?(?![а-яё])/giu, "силуэт$1"],
  [/объектив(?![а-яё])/giu, "кадр"],
  [/объектива(?![а-яё])/giu, "оптики"],
  [/объективом(?![а-яё])/giu, "оптикой"],
  [/объективе(?![а-яё])/giu, "оптике"],
  [/объект(ы|ов|ам|ами|ах|а|у|ом|е)?(?![а-яё])/giu, "предмет$1"],
  [/разъ[её]м/giu, "порт"],
  [/подъ[её]м/giu, "ракурс"],
  [/съедобн/giu, "десертн"],
  [/неотъемлем/giu, "важн"],
  [/объявлен/giu, "карточк"],
];

export function sanitizeRussianStyle(value) {
  let out = String(value)
    .replaceAll("\u2014", "-")
    .replaceAll("\u00ab", '"')
    .replaceAll("\u00bb", '"')
    .replaceAll("\u0451", "е")
    .replaceAll("\u0401", "Е");
  for (const [pattern, replacement] of HARD_SIGN_WORDS) {
    out = out.replace(pattern, replacement);
  }
  return out.replaceAll("\u044a", "").replaceAll("\u042a", "");
}

export function escapeXml(value) {
  return sanitizeRussianStyle(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildShortTeaser(prompt, maxChars = 104) {
  const clean = sanitizeRussianStyle(prompt).replace(/\s+/gu, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxChars) {
    return `${clean.replace(/[.,;:!?-]+$/u, "")}...`;
  }
  const words = clean.split(" ");
  let out = "";
  for (const word of words) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > maxChars) break;
    out = next;
  }
  const base = (out || clean.slice(0, maxChars)).replace(/[.,;:!?-]+$/u, "");
  return `${base}...`;
}

export function wrapText(value, maxCharacters = 54, maxLines = 2) {
  const words = sanitizeRussianStyle(value).replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= maxCharacters) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (words.length > lines.join(" ").split(" ").length && lines.length) {
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/[.,;:!?…-]+$/u, "")}...`;
  }
  return lines;
}

export function makeSvg({
  sourceImage,
  prompt,
  layout = "reference_v2",
  theme = "auto",
  ctaText = "полный промпт в Мусе -> musya.app",
}) {
  const imageUrl = pathToFileURL(sourceImage).href;
  const safeCta = escapeXml(ctaText);
  const teaser = buildShortTeaser(prompt, 104);

  if (layout === "top_light_editorial") {
    const lines = wrapText(teaser, 54, 2)
      .map((line, index) => `<tspan x="1" dy="${index === 0 ? 0 : 26}">${escapeXml(line)}</tspan>`)
      .join("");
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1500" viewBox="0 0 1000 1500">
  <defs>
    <linearGradient id="top-light" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.90"/>
      <stop offset="0.7" stop-color="#ffffff" stop-opacity="0.52"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <image x="0" y="0" width="1000" height="1500" preserveAspectRatio="xMidYMid slice" href="${escapeXml(imageUrl)}" xlink:href="${escapeXml(imageUrl)}"/>
  <rect x="0" y="0" width="1000" height="380" fill="url(#top-light)"/>
  <g transform="translate(52 62)" fill="#171717">
    <text x="1" y="20" font-family="Avenir Next, Avenir, Inter, Noto Sans, Liberation Sans, Helvetica Neue, sans-serif" font-size="17" font-weight="600" letter-spacing="0.6">@musya_gpt</text>
    <text x="-1" y="128" font-family="Avenir Next, Inter, Noto Sans, Liberation Sans, Helvetica Neue, Arial, sans-serif" font-size="104" font-weight="500" letter-spacing="1.2">ПРОМПТ</text>
    <text x="1" y="172" font-family="Avenir Next, Avenir, Inter, Noto Sans, Liberation Sans, Helvetica Neue, sans-serif" font-size="19.5" font-weight="500" opacity="0.94">${lines}</text>
  </g>
  <g transform="translate(52 1396)">
    <rect x="0" y="0" width="356" height="44" rx="22" fill="#17130f" fill-opacity="0.78"/>
    <text x="178" y="28" fill="#ffffff" text-anchor="middle" font-family="Avenir Next, Inter, Noto Sans, Liberation Sans, Helvetica Neue, Arial, sans-serif" font-size="15.5" font-weight="500" letter-spacing="0.2">${safeCta}</text>
  </g>
</svg>`;
  }

  // Default: refined full-bleed reference-v1 / reference_v2 aesthetic measured from approved manual pins (24-y2k, 32-scorpion, 33-water-glasses)
  const resolvedTheme = theme === "light" ? "light" : "dark";
  const lines = wrapText(teaser, 52, 2)
    .map((line, index) => `<tspan x="500" dy="${index === 0 ? 0 : 27}">${escapeXml(line)}</tspan>`)
    .join("");
  const scrimColor = resolvedTheme === "light" ? "#ffffff" : "#161118";
  const scrimEndOpacity = resolvedTheme === "light" ? "0.90" : "0.80";
  const textFill = resolvedTheme === "light" ? "#17130f" : "#ffffff";
  const pillFill = resolvedTheme === "light" ? "#80766e" : "#ffffff";
  const pillOpacity = resolvedTheme === "light" ? "0.26" : "0.38";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1500" viewBox="0 0 1000 1500" data-template="reference-v2-teaser" data-theme="${escapeXml(theme)}">
  <defs>
    <linearGradient id="ref-scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${scrimColor}" stop-opacity="0"/>
      <stop offset="0.46" stop-color="${scrimColor}" stop-opacity="0.38"/>
      <stop offset="1" stop-color="${scrimColor}" stop-opacity="${scrimEndOpacity}"/>
    </linearGradient>
  </defs>
  <image id="source" x="0" y="0" width="1000" height="1500" preserveAspectRatio="xMidYMid slice" href="${escapeXml(imageUrl)}" xlink:href="${escapeXml(imageUrl)}"/>
  <rect x="0" y="960" width="1000" height="540" fill="url(#ref-scrim)"/>
  <text id="heading" x="500" y="1248" fill="${textFill}" text-anchor="middle" font-family="Avenir Next, Inter, Noto Sans, Liberation Sans, Helvetica Neue, Arial, sans-serif" font-size="74" font-weight="400" letter-spacing="1.2">ПРОМПТ</text>
  <text id="prompt" x="500" y="1302" fill="${textFill}" fill-opacity="0.92" text-anchor="middle" font-family="Avenir Next, Avenir, Inter, Noto Sans, Liberation Sans, Helvetica Neue, Arial, sans-serif" font-size="19.5" font-weight="400">${lines}</text>
  <g transform="translate(324 1398)">
    <rect id="pill" x="0" y="0" width="352" height="44" rx="22" fill="${pillFill}" fill-opacity="${pillOpacity}"/>
    <text id="pill-text" x="176" y="28" fill="#17130f" text-anchor="middle" font-family="Avenir Next, Inter, Noto Sans, Liberation Sans, Helvetica Neue, Arial, sans-serif" font-size="15.5" font-weight="500" letter-spacing="0.1">${safeCta}</text>
  </g>
</svg>`;
}

// Adaptive bottom luminance check inside Chromium (same physical logic as approved reference-v1)
async function applyAdaptiveBottomTheme() {
  const root = document.documentElement;
  if (root.getAttribute("data-template") !== "reference-v2-teaser") return;
  let theme = root.getAttribute("data-theme") || "auto";
  if (theme === "auto") {
    try {
      const srcEl = document.querySelector("#source");
      const href = srcEl?.getAttribute("href") || srcEl?.getAttribute("xlink:href");
      if (href) {
        const image = new Image();
        image.src = href;
        await image.decode();
        const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
        canvas.width = 64;
        canvas.height = 96;
        const ctx = canvas.getContext("2d");
        const scale = Math.max(64 / image.width, 96 / image.height);
        ctx.drawImage(image, (64 - image.width * scale) / 2, (96 - image.height * scale) / 2, image.width * scale, image.height * scale);
        const pixels = ctx.getImageData(12, 74, 40, 18).data;
        const linear = (c) => {
          const v = c / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        };
        let lum = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          lum += linear(pixels[i]) * 0.2126 + linear(pixels[i + 1]) * 0.7152 + linear(pixels[i + 2]) * 0.0722;
        }
        theme = lum / (pixels.length / 4) >= 0.34 ? "light" : "dark";
      }
    } catch {
      theme = "dark";
    }
  }
  const light = theme === "light";
  for (const el of document.querySelectorAll("#heading, #prompt")) {
    el.setAttribute("fill", light ? "#17130f" : "#ffffff");
  }
  const stops = document.querySelectorAll("#ref-scrim stop");
  stops.forEach((s) => s.setAttribute("stop-color", light ? "#ffffff" : "#161118"));
  if (stops[1]) stops[1].setAttribute("stop-opacity", light ? "0.52" : "0.38");
  if (stops[2]) stops[2].setAttribute("stop-opacity", light ? "0.92" : "0.80");
  const pill = document.querySelector("#pill");
  const pillText = document.querySelector("#pill-text");
  if (pill) {
    pill.setAttribute("fill", light ? "#17130f" : "#ffffff");
    pill.setAttribute("fill-opacity", light ? "0.14" : "0.86");
  }
  if (pillText) {
    pillText.setAttribute("fill", "#17130f");
  }
}

function expandHome(value) {
  if (value === "~") return process.env.HOME;
  if (value.startsWith("~/")) return path.join(process.env.HOME, value.slice(2));
  return value;
}

function resolvePlaywrightChromium(rendererConfig = {}) {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    "playwright",
    rendererConfig.playwright_module ? expandHome(rendererConfig.playwright_module) : null,
  ].filter(Boolean);
  for (const mod of candidates) {
    try {
      const loaded = require(mod);
      if (loaded?.chromium) return loaded.chromium;
    } catch {
      // Try next candidate
    }
  }
  throw new Error("Playwright module not found. Install playwright or set PLAYWRIGHT_MODULE.");
}

async function resolveChromeExecutable(rendererConfig = {}) {
  const candidates = [
    process.env.CHROME_EXECUTABLE,
    rendererConfig.chrome_executable ? expandHome(rendererConfig.chrome_executable) : null,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ].filter(Boolean);
  for (const exe of candidates) {
    try {
      await fs.access(exe);
      return exe;
    } catch {
      // Fall through to Playwright bundled chromium
    }
  }
  return undefined;
}

export async function renderWithPlaywright(svgFile, outputFile, rendererConfig) {
  const chromium = resolvePlaywrightChromium(rendererConfig);
  const executablePath = await resolveChromeExecutable(rendererConfig);
  const launchOptions = {
    headless: true,
    args: [
      "--allow-file-access-from-files",
      "--disable-background-networking",
      "--disable-component-update",
      "--no-first-run",
      "--no-sandbox",
    ],
  };
  if (executablePath) {
    launchOptions.executablePath = executablePath;
  }
  const browser = await chromium.launch(launchOptions);
  try {
    const context = await browser.newContext({
      viewport: { width: 1000, height: 1500 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(pathToFileURL(svgFile).href, { waitUntil: "load" });
    await page.evaluate(applyAdaptiveBottomTheme);
    await page.screenshot({ path: outputFile, type: "png" });
    await context.close();
  } finally {
    await browser.close();
  }
}

async function main() {
  const [id] = process.argv.slice(2);
  if (!id) throw new Error("Usage: npm run factory:render -- <run-id>");
  const manifest = await loadManifest(id);
  const config = await readJson(CONFIG_PATH);
  if (manifest.status === "rendered") {
    console.log(manifest.assets.final_image);
    return;
  }
  if (manifest.status !== "generated") {
    throw new Error(`Run must be generated before rendering; current status is ${manifest.status}`);
  }
  if (!manifest.assets.source_image) throw new Error("Set assets.source_image in manifest");
  if (!manifest.content.prompt_ru.trim()) throw new Error("Set content.prompt_ru in manifest");

  const sourceImage = resolveProjectPath(manifest.assets.source_image);
  await fs.access(sourceImage);
  const runDirectory = path.join(FACTORY_DIR, "runs", id);
  const svgFile = path.join(runDirectory, "card.svg");
  const outputFile = path.join(runDirectory, "pin.png");
  await fs.writeFile(
    svgFile,
    makeSvg({
      sourceImage,
      prompt: manifest.content.prompt_ru,
      layout: manifest.content.layout || "reference_v2",
      theme: manifest.content.text_theme || "auto",
      ctaText: config.content?.cta_pill_text || "полный промпт в Мусе -> musya.app",
    }),
    "utf8",
  );
  await renderWithPlaywright(svgFile, outputFile, config.renderer);

  manifest.assets.final_image = path.relative(ROOT_DIR, outputFile);
  transitionManifest(manifest, "rendered", "Rendered 1000x1500 teaser card with local Playwright and Chrome");
  await syncManifest(manifest);
  console.log(manifest.assets.final_image);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
