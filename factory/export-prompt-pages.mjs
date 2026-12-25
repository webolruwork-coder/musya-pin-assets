#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { loadManifest, readJson, resolvePillarMeta } from "./cli.mjs";
import { buildShortTeaser, sanitizeRussianStyle } from "./render.mjs";

const FACTORY_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.dirname(FACTORY_DIR);
const CONFIG_PATH = path.join(FACTORY_DIR, "config.json");
const STATE_PATH = path.join(FACTORY_DIR, "state.json");

const DEFAULT_TWEAKS_BY_PILLAR = {
  "3D и материалы": [
    { slot: "addon", label: "Флакон духов", append: " Замени главный предмет на прозрачный флакон духов без надписей." },
    { slot: "addon", label: "3D-логотип", append: " Сделай форму в виде стеклянного значка логотипа." },
    { slot: "bg", label: "Графитовый фон", append: " Поставь предмет на графитовый матовый стол." },
    { slot: "photo", label: "+ По своему фото", append: " Возьми форму предмета с прикрепленного фото." },
  ],
  "Предметная фотосессия": [
    { slot: "addon", label: "Банка крема", append: " В центре кадра минималистичная матовая банка крема без логотипов." },
    { slot: "bg", label: "Капли воды", append: " Добавь реалистичные капли воды и влажные блики на поверхности." },
    { slot: "light", label: "Утренний луч", append: " Освещение: мягкий утренний солнечный луч сбоку и длинные тени." },
    { slot: "photo", label: "+ Свой товар по фото", append: " Сохрани форму и упаковку товара с загруженного фото." },
  ],
  "Портрет": [
    { slot: "light", label: "Прямая вспышка", append: " Жесткая прямая студийная вспышка в лоб, глянцевые блики на коже." },
    { slot: "bg", label: "Чистый молочный фон", append: " Чистый бесшовный молочно-белый студийный фон." },
    { slot: "frame", label: "Макро-крупный план", append: " Плотный крупный портрет, фокус на глазах и естественной фактуре кожи." },
    { slot: "photo", label: "+ Со своим лицом", append: " Сохрани черты лица и внешность человека с прикрепленного фото." },
  ],
  "Мода": [
    { slot: "light", label: "Ночная вспышка", append: " Прямая репортажная вспышка на темном ночном фоне." },
    { slot: "bg", label: "Подиум показа", append: " Фон: глянцевый подиум модного показа с размытыми силуэтами зала." },
    { slot: "photo", label: "+ По своему фото", append: " Сохрани внешность модели или одежду с загруженного фото." },
  ],
  "Beauty": [
    { slot: "light", label: "Золотой час", append: " Теплый закатный боковой свет подчеркивает сияние и микрорельеф кожи." },
    { slot: "bg", label: "Ледяной голубой фон", append: " Чистый холодный голубовато-белый студийный фон." },
    { slot: "photo", label: "+ Со своим фото", append: " Сохрани черты лица с загруженного фото-референса." },
  ],
};

export function buildPromptPagePayload(manifest, config) {
  const rawPillar = sanitizeRussianStyle(manifest.production?.pillar || "Портрет").replace("съёмка", "фотосессия").replace("съемка", "фотосессия");
  const pillarMeta = resolvePillarMeta(config, manifest.production?.pillar || "Портрет");
  const baseUrl = config.hosting.public_base_url.replace(/\/$/u, "");
  const promptsDir = config.hosting.prompts_directory || "prompts";
  const rawDir = config.hosting.raw_directory || "pins/raw";

  const pinImageUrl =
    manifest.assets.media_url || `${baseUrl}/${config.hosting.directory}/${manifest.id}.png`;
  const cleanImageUrl =
    manifest.assets.raw_media_url ||
    (manifest.assets.source_image ? `${baseUrl}/${rawDir}/${manifest.id}.png` : pinImageUrl);

  const rawTweaks =
    Array.isArray(manifest.content.tweaks) && manifest.content.tweaks.length > 0
      ? manifest.content.tweaks
      : DEFAULT_TWEAKS_BY_PILLAR[rawPillar] || DEFAULT_TWEAKS_BY_PILLAR["Портрет"];

  const tweaks = rawTweaks.map((t) => ({
    ...t,
    label: sanitizeRussianStyle(t.label),
    ...(t.find ? { find: sanitizeRussianStyle(t.find) } : {}),
    ...(t.replace ? { replace: sanitizeRussianStyle(t.replace) } : {}),
    ...(t.append ? { append: sanitizeRussianStyle(t.append) } : {}),
  }));

  const fullPrompt = sanitizeRussianStyle(manifest.content.prompt_ru).trim();
  const promptTeaser = buildShortTeaser(fullPrompt, 112);
  const hiddenCharsCount = Math.max(40, fullPrompt.length - promptTeaser.replace(/\.\.\.$/u, "").length);

  return {
    version: 2,
    slug: manifest.id,
    title: sanitizeRussianStyle(manifest.content.title_ru),
    description: sanitizeRussianStyle(manifest.content.description_ru),
    promptTeaser,
    hiddenCharsCount,
    prompt: fullPrompt,
    category: pillarMeta.campaignSlug,
    categoryLabel: rawPillar,
    model: manifest.content.recommended_model || pillarMeta.defaultModel,
    board: sanitizeRussianStyle(manifest.publishing.board || pillarMeta.board),
    pinImageUrl,
    cleanImageUrl,
    hasOverlayOnImage: cleanImageUrl === pinImageUrl,
    width: config.content.width || 1000,
    height: config.content.height || 1500,
    tags: (manifest.content.keywords_ru || []).map(sanitizeRussianStyle),
    tweaks,
    targetUrl: manifest.publishing.target_url,
    jsonUrl: `${baseUrl}/${promptsDir}/${manifest.id}.json`,
    publishedAt:
      manifest.publishing.scheduled_at ||
      manifest.production?.planned_at_local ||
      manifest.updated_at,
  };
}

export async function exportPromptPages({ onlyIds = null, mergeIndex = false } = {}) {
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
      promptTeaser: payload.promptTeaser,
      category: payload.category,
      categoryLabel: payload.categoryLabel,
      model: payload.model,
      cleanImageUrl: payload.cleanImageUrl,
      pinImageUrl: payload.pinImageUrl,
      publishedAt: payload.publishedAt,
    });
  }

  if (mergeIndex && onlyIds) {
    if (exported.length !== onlyIds.length) throw new Error("Incomplete page export");
    const previous = await readJson(path.join(promptsDir, "index.json"));
    exported.push(...previous.items.filter(item => !onlyIds.includes(item.slug)));
  }
  exported.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  await fs.writeFile(
    path.join(promptsDir, "index.json"),
    `${JSON.stringify({ version: 2, count: exported.length, items: exported }, null, 2)}\n`,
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
