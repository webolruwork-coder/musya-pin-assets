#!/usr/bin/env node

import { pinCopy } from "./pin-copy.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { dailyTargetForDate, buildTargetUrl, loadManifest, readJson, resolvePillarMeta } from "./cli.mjs";
import { escapeXml, sanitizeRussianStyle } from "./render.mjs";

const FACTORY_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.dirname(FACTORY_DIR);
const CONFIG_PATH = path.join(FACTORY_DIR, "config.json");
const STATE_PATH = path.join(FACTORY_DIR, "state.json");

export const BOARD_RSS_FEEDS = [
  {
    slug: "ai-portraits",
    board: "ИИ-фотосессии и портреты",
    title: "Musya GPT - ИИ-фотосессии и портреты (промпты)",
    description: "Журнальные портреты и готовые промпты для генерации фото в Musya GPT.",
  },
  {
    slug: "3d-liquid-glass",
    board: "3D и Liquid Glass промпты",
    title: "Musya GPT - 3D и Liquid Glass промпты",
    description: "Коллекционные 3D-персонажи, жидкое стекло и тактильные рендеры в Musya GPT.",
  },
  {
    slug: "beauty-macro",
    board: "Beauty-макро и косметика в ИИ",
    title: "Musya GPT - Beauty-макро и косметика в ИИ",
    description: "Бьюти-портреты, макротекстуры косметики и рекламный свет в Musya GPT.",
  },
  {
    slug: "fashion-editorial",
    board: "Fashion и рекламные кампейны в ИИ",
    title: "Musya GPT - Fashion и рекламные кампейны в ИИ",
    description: "Модные кампейны, вспышка и журнальная эстетика в Musya GPT.",
  },
  {
    slug: "concept-art",
    board: "Концептуальный AI-арт и постеры",
    title: "Musya GPT - Концептуальный AI-арт и постеры",
    description: "Сюрреалистичные сцены, масштабные метафоры и постеры в Musya GPT.",
  },
  {
    slug: "product-cards",
    board: "Нейрофотосессия товаров · WB и Ozon",
    title: "Musya GPT - Нейрофотосессия товаров",
    description: "Рекламная предметная фотосессия флаконов, гаджетов и товаров в Musya GPT.",
  },
];

export function parsePlannedUtcMs(plannedAtLocal, timezone = "Europe/Moscow") {
  const raw = String(plannedAtLocal ?? "").trim();
  if (!raw) return null;
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/u.test(raw);
  const iso = hasOffset ? raw : `${raw}${timezone === "Europe/Moscow" ? "+03:00" : "Z"}`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function buildRssItem({
  manifest,
  config,
  siteOrigin = "https://musya.app",
  imageBaseUrl = "https://musya.app/pinterest-pins",
  imageLengthBytes = 1500000,
  plannedMs = Date.now(),
}) {
  const pillar = manifest.production?.pillar || null;
  const pillarMeta = resolvePillarMeta(config, pillar);
  const board = manifest.publishing?.board || pillarMeta.board;
  const copy = pinCopy(manifest.content);
  const title = sanitizeRussianStyle(copy.title);
  const description = sanitizeRussianStyle(copy.description);
  const rawTarget =
    manifest.publishing?.target_url?.includes("/p/")
      ? manifest.publishing.target_url
      : buildTargetUrl(config, manifest.id, pillar);
  const link = rawTarget.startsWith("http")
    ? rawTarget
    : `${siteOrigin.replace(/\/$/u, "")}/${rawTarget.replace(/^\//u, "")}`;
  const imageUrl = `${imageBaseUrl.replace(/\/$/u, "")}/${manifest.id}.png`;
  const pubDate = new Date(plannedMs).toUTCString();
  const safeLength = Math.max(1024, Number(imageLengthBytes) || 1500000);

  return {
    id: manifest.id,
    board,
    title,
    description,
    link,
    imageUrl,
    pubDate,
    plannedMs,
    xml: [
      "    <item>",
      `      <title>${escapeXml(title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="false">musya-pin-${escapeXml(manifest.id)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      `      <description>${escapeXml(description)}</description>`,
      `      <enclosure url="${escapeXml(imageUrl)}" length="${safeLength}" type="image/png" />`,
      `      <media:content url="${escapeXml(imageUrl)}" fileSize="${safeLength}" type="image/png" medium="image" width="1000" height="1500" />`,
      "    </item>",
    ].join("\n"),
  };
}

export function buildRssChannelXml({
  title,
  description,
  siteOrigin = "https://musya.app",
  feedUrl,
  items,
  nowMs = Date.now(),
}) {
  const sorted = [...items].sort((a, b) => b.plannedMs - a.plannedMs);
  const lastBuildDate = new Date(nowMs).toUTCString();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(title)}</title>`,
    `    <link>${escapeXml(siteOrigin)}</link>`,
    `    <description>${escapeXml(description)}</description>`,
    "    <language>ru</language>",
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
    ...sorted.map((item) => item.xml),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}

export function selectReleasedItemsForBoard({
  allBoardItems,
  nowMs = Date.now(),
  minPerBoard = 1,
  maxItems = 50,
}) {
  const asc = [...allBoardItems].sort((a, b) => a.plannedMs - b.plannedMs);
  const due = asc.filter((item) => item.plannedMs <= nowMs);
  if (due.length >= minPerBoard) {
    return due.slice(-maxItems);
  }
  return asc.slice(0, Math.max(minPerBoard, due.length)).slice(-maxItems);
}

export async function generateAllRssFeeds({
  outDir = path.join(FACTORY_DIR, "rss"),
  siteOrigin = "https://musya.app",
  rssBasePath = "/pinterest-rss",
  imageBasePath = "/pinterest-pins",
  minDate = "2026-12-22",
  minPerBoard = 1,
  nowMs = Date.now(),
} = {}) {
  const config = await readJson(CONFIG_PATH);
  const state = await readJson(STATE_PATH);
  await fs.mkdir(outDir, { recursive: true });

  const eligibleRuns = (state.runs || []).filter(
    (run) => run.id >= `${minDate}-` && run.status === "hosted",
  );

  const builtItems = [];
  for (const run of eligibleRuns) {
    const manifest = await loadManifest(run.id);
    if (manifest.approval?.status !== "approved") continue;
    const pinDiskPath = path.join(ROOT_DIR, "pins", `${manifest.id}.png`);
    let imageLengthBytes = 1500000;
    try {
      const st = await fs.stat(pinDiskPath);
      imageLengthBytes = st.size;
    } catch {
      continue;
    }
    const plannedMs =
      parsePlannedUtcMs(manifest.production?.planned_at_local, config.timezone) ??
      Date.parse(manifest.created_at) ??
      nowMs;
    builtItems.push(
      buildRssItem({
        manifest,
        config,
        siteOrigin,
        imageBaseUrl: `${siteOrigin.replace(/\/$/u, "")}${imageBasePath}`,
        imageLengthBytes,
        plannedMs,
      }),
    );
  }

  const summaryFeeds = [];
  const allReleasedMap = new Map();

  for (const boardMeta of BOARD_RSS_FEEDS) {
    const boardItems = builtItems.filter((item) => item.board === boardMeta.board);
    const released = selectReleasedItemsForBoard({
      allBoardItems: boardItems,
      nowMs,
      minPerBoard,
    });
    for (const item of released) {
      allReleasedMap.set(item.id, item);
    }
    const feedUrl = `${siteOrigin.replace(/\/$/u, "")}${rssBasePath}/${boardMeta.slug}.xml`;
    const xml = buildRssChannelXml({
      title: boardMeta.title,
      description: boardMeta.description,
      siteOrigin,
      feedUrl,
      items: released,
      nowMs,
    });
    const filePath = path.join(outDir, `${boardMeta.slug}.xml`);
    await fs.writeFile(filePath, xml, "utf8");
    summaryFeeds.push({
      slug: boardMeta.slug,
      board: boardMeta.board,
      feedUrl,
      releasedCount: released.length,
      queuedTotalCount: boardItems.length,
      latestPinId: released.at(-1)?.id || null,
    });
  }

  const allReleased = [...allReleasedMap.values()];
  const allFeedUrl = `${siteOrigin.replace(/\/$/u, "")}${rssBasePath}/all.xml`;
  await fs.writeFile(
    path.join(outDir, "all.xml"),
    buildRssChannelXml({
      title: "Musya GPT - Все промпты для ИИ-фото",
      description: "Автоматическая лента новых пинов и промптов Musya GPT.",
      siteOrigin,
      feedUrl: allFeedUrl,
      items: allReleased,
      nowMs,
    }),
    "utf8",
  );

  const today = new Date(nowMs + 3 * 3600000).toISOString().slice(0, 10);
  let readyThrough = null;
  for (let offset = 0; offset <= builtItems.length; offset++) {
    const day = new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
    if (builtItems.filter(item => item.id.startsWith(day + "-slot-")).length < dailyTargetForDate(config, day)) break;
    readyThrough = day;
  }
  const statusPayload = {
    readyThrough,
    generatedAt: new Date(nowMs).toISOString(),
    minDate,
    totalHostedApprovedPins: builtItems.length,
    totalReleasedInRss: allReleased.length,
    feeds: summaryFeeds,
  };
  await fs.writeFile(path.join(outDir, "status.json"), `${JSON.stringify(statusPayload, null, 2)}\n`, "utf8");
  return statusPayload;
}

function parseOption(name, fallback = null) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx === -1 ? fallback : process.argv[idx + 1];
}

async function main() {
  const outDir = parseOption("out-dir", path.join(FACTORY_DIR, "rss"));
  const minDate = parseOption("min-date", "2026-12-22");
  const minPerBoard = Number(parseOption("min-per-board", "1"));
  const result = await generateAllRssFeeds({ outDir, minDate, minPerBoard });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
