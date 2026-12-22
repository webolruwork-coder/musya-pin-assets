#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { buildTargetUrl, loadManifest, readJson, resolvePillarMeta, syncManifest, transitionManifest } from "./cli.mjs";

const FACTORY_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.dirname(FACTORY_DIR);
const CONFIG_PATH = path.join(FACTORY_DIR, "config.json");
const STATE_PATH = path.join(FACTORY_DIR, "state.json");

const CSV_HEADERS = [
  "Title",
  "Media URL",
  "Pinterest board",
  "Thumbnail",
  "Description",
  "Link",
  "Publish date",
  "Keywords",
];

export function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/u.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function resolveCsvPublishDateUtc(plannedAtLocal, timezone = "Europe/Moscow", nowMs = Date.now()) {
  const raw = String(plannedAtLocal ?? "").trim();
  if (!raw) return "";
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/u.test(raw);
  const isoWithOffset = hasOffset
    ? raw
    : `${raw}${timezone === "Europe/Moscow" ? "+03:00" : "Z"}`;
  const targetMs = Date.parse(isoWithOffset);
  if (!Number.isFinite(targetMs)) return "";
  // Pinterest CSV requires future UTC timestamps (YYYY-MM-DDTHH:MM:SS); blank publishes immediately.
  if (targetMs <= nowMs + 45 * 60 * 1000) {
    return "";
  }
  return new Date(targetMs).toISOString().slice(0, 19);
}

export function buildCsvRow(manifest, config, nowMs = Date.now()) {
  const pillar = manifest.production?.pillar || null;
  const pillarMeta = resolvePillarMeta(config, pillar);
  const title = manifest.content.title_ru.trim().slice(0, 100);
  const mediaUrl =
    manifest.assets.media_url ||
    `${config.hosting.public_base_url.replace(/\/$/u, "")}/${config.hosting.directory}/${manifest.id}.png`;
  const board = manifest.publishing.board || pillarMeta.board;
  const description = manifest.content.description_ru.trim().slice(0, 500);
  const link =
    manifest.publishing.target_url?.includes("/p/")
      ? manifest.publishing.target_url
      : buildTargetUrl(config, manifest.id, pillar);
  const publishDate = resolveCsvPublishDateUtc(
    manifest.production?.planned_at_local,
    config?.timezone || "Europe/Moscow",
    nowMs,
  );
  const keywords = (manifest.content.keywords_ru || []).join(", ");

  return [title, mediaUrl, board, "", description, link, publishDate, keywords];
}

export function serializeCsv(rows) {
  const lines = [CSV_HEADERS.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function buildPinterestApiPinPayload(manifest, config, boardId) {
  const pillar = manifest.production?.pillar || null;
  const link =
    manifest.publishing.target_url?.includes("/p/")
      ? manifest.publishing.target_url
      : buildTargetUrl(config, manifest.id, pillar);
  const mediaUrl =
    manifest.assets.media_url ||
    `${config.hosting.public_base_url.replace(/\/$/u, "")}/${config.hosting.directory}/${manifest.id}.png`;

  return {
    board_id: boardId,
    title: manifest.content.title_ru.trim().slice(0, 100),
    description: manifest.content.description_ru.trim().slice(0, 500),
    link,
    alt_text: manifest.content.title_ru.trim().slice(0, 500),
    media_source: {
      source_type: "image_url",
      url: mediaUrl,
    },
  };
}

async function exportCsvBatch({ date = null, outDir = null }) {
  const config = await readJson(CONFIG_PATH);
  const state = await readJson(STATE_PATH);
  const datePrefixes = date ? date.split(",").map((d) => d.trim()).filter(Boolean) : null;
  const folderLabel = datePrefixes ? (datePrefixes.length === 1 ? datePrefixes[0] : `${datePrefixes[0]}_to_${datePrefixes[datePrefixes.length - 1]}`) : "ready";
  const targetDir = outDir
    ? path.resolve(ROOT_DIR, outDir)
    : path.join(FACTORY_DIR, "exports", folderLabel);
  const singlesDir = path.join(targetDir, "singles");
  await fs.mkdir(singlesDir, { recursive: true });

  const candidates = state.runs.filter((run) => {
    if (datePrefixes && !datePrefixes.some((prefix) => run.id.startsWith(`${prefix}-`))) return false;
    return ["hosted", "validated"].includes(run.status);
  });

  const rows = [];
  const seenTitles = new Set();
  const included = [];

  for (const item of candidates) {
    const manifest = await loadManifest(item.id);
    if (manifest.approval?.status !== "approved") continue;
    const normTitle = manifest.content.title_ru.trim().toLowerCase();
    if (!normTitle || seenTitles.has(normTitle)) {
      throw new Error(`Duplicate or empty title_ru in CSV batch: ${manifest.id}`);
    }
    seenTitles.add(normTitle);
    const row = buildCsvRow(manifest, config);
    rows.push(row);
    included.push(manifest.id);
    await fs.writeFile(path.join(singlesDir, `${manifest.id}.csv`), serializeCsv([row]), "utf8");
  }

  const csvFile = path.join(targetDir, "pinterest.csv");
  await fs.writeFile(csvFile, serializeCsv(rows), "utf8");
  return { count: included.length, csvFile, singlesDir, included };
}

async function publishViaPinterestApi({ id, live = false }) {
  const config = await readJson(CONFIG_PATH);
  const manifest = await loadManifest(id);
  if (manifest.approval?.status !== "approved" || !["hosted", "validated"].includes(manifest.status)) {
    throw new Error(`Run ${id} must be approved and hosted/validated before publishing`);
  }

  const boardId = process.env.PINTEREST_BOARD_ID || "<BOARD_ID_FROM_V5_BOARDS>";
  const payload = buildPinterestApiPinPayload(manifest, config, boardId);

  if (!live) {
    return { dry_run: true, endpoint: "POST https://api.pinterest.com/v5/pins", payload };
  }

  const token = process.env.PINTEREST_ACCESS_TOKEN;
  if (!token) {
    throw new Error("Set PINTEREST_ACCESS_TOKEN in environment before --live Pinterest API publish");
  }

  const response = await fetch("https://api.pinterest.com/v5/pins", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(`Pinterest API v5 error (${response.status}): ${JSON.stringify(body)}`);
  }

  manifest.publishing.provider = "pinterest_api_v5";
  manifest.publishing.pinterest_pin_id = body.id;
  manifest.publishing.scheduled_at = new Date().toISOString();
  if (manifest.status === "hosted") {
    transitionManifest(manifest, "scheduled", `Scheduled via Pinterest API v5: ${body.id}`);
  }
  transitionManifest(manifest, "published", `Published via Pinterest API v5: ${body.id}`);
  await syncManifest(manifest);
  return { dry_run: false, pin_id: body.id, url: `https://www.pinterest.com/pin/${body.id}/` };
}

async function main() {
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf("--mode");
  const mode = modeIdx !== -1 ? args[modeIdx + 1] : "csv";
  const dateIdx = args.indexOf("--date");
  const date = dateIdx !== -1 ? args[dateIdx + 1] : null;
  const idIdx = args.indexOf("--id");
  const id = idIdx !== -1 ? args[idIdx + 1] : null;
  const live = args.includes("--live");

  if (mode === "csv") {
    const res = await exportCsvBatch({ date });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (mode === "api") {
    if (!id) throw new Error("Pass --id <run-id> for --mode api");
    const res = await publishViaPinterestApi({ id, live });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
  throw new Error("Supported modes: --mode csv | --mode api");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
