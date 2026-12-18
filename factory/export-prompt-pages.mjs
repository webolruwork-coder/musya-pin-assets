#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { loadManifest, readJson, resolvePillarMeta } from "./cli.mjs";

const FACTORY_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.dirname(FACTORY_DIR);
const CONFIG_PATH = path.join(FACTORY_DIR, "config.json");
const STATE_PATH = path.join(FACTORY_DIR, "state.json");

const DEFAULT_TWEAKS_BY_PILLAR = {
  "3D и материалы": [
    { slot: "addon", label: "Флакон духов", append: " Замени главный объект на прозрачный флакон духов без надписей." },
    { slot: "addon", label: "3D-логотип", append: " Сделай объект в форме объёмного стеклянного значка логотипа." },
    { slot: "bg", label: "Тёмный стол", append: " Поставь объект на тёмно-графитовый матовый стол." },
    { slot: "photo", label: "+ По своему фото", append: " Возьми форму предмета с прикреплённого фото." },
  ],
  "Предметная съёмка": [
    { slot: "addon", label: "Банка крема", append: " В центре кадра минималистичная матовая банка крема без логотипов." },
    { slot: "bg", label: "Капли воды", append: " Добавь реалистичные капли воды и влажные блики на поверхности." },
    { slot: "light", label: "Утренний свет", append: " Освещение: мягкий утренний солнечный луч сбоку и длинные тени." },
    { slot: "photo", label: "+ Свой товар по фото", append: " Сохрани форму и упаковку товара с загруженного фото." },
  ],
  "Портрет": [
    { slot: "light", label: "Мягкий дневной свет", append: " Мягкий рассеянный свет из окна, спокойные естественные тени." },
    { slot: "bg", label: "Светлый студийный фон", append: " Чистый тёпло-серый студийный фон без лишних деталей." },
    { slot: "frame", label: "Крупный план", append: " Крупный портрет по плечи, фокус на глазах и естественной фактуре кожи." },
    { slot: "photo", label: "+ Со своим лицом", append: " Сохрани черты лица и внешность человека с прикреплённого фото." },
  ],
  "Мода": [
    { slot: "light", label: "Прямая вспышка", append: " Снято со встроенной прямой вспышкой в эстетике глянцевого кампейна." },
    { slot: "bg", label: "Городская улица", append: " Фон: вечерняя улица мегаполиса с мягким размытием огней." },
    { slot: "photo", label: "+ По своему фото", append: " Сохрани внешность модели или одежду с загруженного фото." },
  ],
  "Beauty": [
    { slot: "light", label: "Золотой час", append: " Тёплый закатный боковой свет подчёркивает сияние и микрорельеф кожи." },
    { slot: "bg", label: "Молочный фон", append: " Чистый молочно-бежевый студийный фон в тон кожи." },
    { slot: "photo", label: "+ Со своим фото", append: " Сохрани черты лица с загруженного фото-референса." },
  ],
};

export function buildPromptPagePayload(manifest, config) {
  const pillar = manifest.production?.pillar || "Портрет";
  const pillarMeta = resolvePillarMeta(config, pillar);
  const baseUrl = config.hosting.public_base_url.replace(/\/$/u, "");
  const promptsDir = config.hosting.prompts_directory || "prompts";
  const rawDir = config.hosting.raw_directory || "pins/raw";

  const pinImageUrl =
    manifest.assets.media_url || `${baseUrl}/${config.hosting.directory}/${manifest.id}.png`;
  const cleanImageUrl =
    manifest.assets.raw_media_url ||
    (manifest.assets.source_image ? `${baseUrl}/${rawDir}/${manifest.id}.png` : pinImageUrl);

  const tweaks =
    Array.isArray(manifest.content.tweaks) && manifest.content.tweaks.length > 0
      ? manifest.content.tweaks
      : DEFAULT_TWEAKS_BY_PILLAR[pillar] || DEFAULT_TWEAKS_BY_PILLAR["Портрет"];

  return {
    version: 1,
    slug: manifest.id,
    title: manifest.content.title_ru,
    description: manifest.content.description_ru,
    prompt: manifest.content.prompt_ru,
    category: pillarMeta.campaignSlug,
    categoryLabel: pillar,
    model: manifest.content.recommended_model || pillarMeta.defaultModel,
    board: manifest.publishing.board || pillarMeta.board,
    pinImageUrl,
    cleanImageUrl,
    hasOverlayOnImage: cleanImageUrl === pinImageUrl,
    width: config.content.width || 1000,
    height: config.content.height || 1500,
    tags: manifest.content.keywords_ru || [],
    tweaks,
    targetUrl: manifest.publishing.target_url,
    jsonUrl: `${baseUrl}/${promptsDir}/${manifest.id}.json`,
    publishedAt:
      manifest.publishing.scheduled_at ||
      manifest.production?.planned_at_local ||
      manifest.updated_at,
  };
}

export async function exportPromptPages({ onlyIds = null } = {}) {
  const config = await readJson(CONFIG_PATH);
  const state = await readJson(STATE_PATH);
  const promptsDir = path.join(ROOT_DIR, config.hosting.prompts_directory || "prompts");
  const rawDir = path.join(ROOT_DIR, config.hosting.raw_directory || "pins/raw");
  await fs.mkdir(promptsDir, { recursive: true });
  await fs.mkdir(rawDir, { recursive: true });

  const exported = [];
  for (const entry of state.runs) {
    if (onlyIds && !onlyIds.includes(entry.id)) continue;
    if (!["validated", "hosted", "scheduled", "published"].includes(entry.status)) continue;

    let manifest;
    try {
      manifest = await loadManifest(entry.id);
    } catch {
      continue;
    }
    if (entry.status === "validated" && manifest.approval?.status !== "approved") continue;
    if (!manifest.content?.prompt_ru || !manifest.content?.title_ru) continue;

    // Copy clean raw source image (without pin text overlay) if present locally
    if (manifest.assets?.source_image) {
      const srcPath = path.isAbsolute(manifest.assets.source_image)
        ? manifest.assets.source_image
        : path.join(ROOT_DIR, manifest.assets.source_image);
      try {
        await fs.access(srcPath);
        const ext = path.extname(srcPath) || ".png";
        const rawRel = path.posix.join(config.hosting.raw_directory || "pins/raw", `${manifest.id}${ext}`);
        await fs.copyFile(srcPath, path.join(ROOT_DIR, rawRel));
        manifest.assets.raw_media_url = `${config.hosting.public_base_url.replace(/\/$/u, "")}/${rawRel}`;
      } catch {
        // Fallback to pin image if raw source image was not committed
      }
    }

    const payload = buildPromptPagePayload(manifest, config);
    await fs.writeFile(
      path.join(promptsDir, `${manifest.id}.json`),
      `${JSON.stringify(payload, null, 2)}\n`,
      "utf8",
    );
    exported.push({
      slug: payload.slug,
      title: payload.title,
      category: payload.category,
      categoryLabel: payload.categoryLabel,
      model: payload.model,
      cleanImageUrl: payload.cleanImageUrl,
      pinImageUrl: payload.pinImageUrl,
      publishedAt: payload.publishedAt,
    });
  }

  exported.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  await fs.writeFile(
    path.join(promptsDir, "index.json"),
    `${JSON.stringify({ version: 1, count: exported.length, items: exported }, null, 2)}\n`,
    "utf8",
  );
  return { count: exported.length, directory: promptsDir };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  exportPromptPages({ onlyIds: ids.length ? ids : null })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    });
}
