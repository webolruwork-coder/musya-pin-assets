import assert from "node:assert/strict";
import test from "node:test";

import { buildTargetUrl, createManifest, productionSlots, resolvePillarMeta, validateManifest } from "../cli.mjs";
import { buildPromptPagePayload } from "../export-prompt-pages.mjs";
import { BOARD_RSS_FEEDS, buildRssChannelXml, buildRssItem, selectReleasedItemsForBoard } from "../build-rss-feeds.mjs";
import { buildCsvRow, buildPinterestApiPinPayload, serializeCsv } from "../publish-pinterest.mjs";
import { makeSvg, sanitizeRussianStyle } from "../render.mjs";

const SAMPLE_CONFIG = {
  version: 2,
  timezone: "Europe/Moscow",
  search: {
    query: "промпт",
    query_pool: ["промпт", "liquid glass 3D prompt", "editorial portrait AI prompt"],
    result_limit: 25,
    min_posts_analyzed: 15,
    min_reference_images_reviewed: 3,
    require_performance_evidence: true,
    require_public_saves: false,
  },
  content: {
    board: "Промпты для нейросетей",
    boards_by_pillar: {
      "3D и материалы": {
        board: "3D и Liquid Glass промпты",
        campaign_slug: "3d_liquid_glass",
        default_model: "Nano Banana Pro",
      },
      Портрет: {
        board: "ИИ-фотосессии и портреты",
        campaign_slug: "ai_portraits",
        default_model: "Nano Banana Pro",
      },
    },
    target_url: "https://musya.app/image-generation",
    prompt_page_base_url: "https://musya.app/p",
    utm: { source: "pinterest", medium: "organic_pin" },
    width: 1000,
    height: 1500,
  },
  production: {
    daily_target: 3,
    schedule_times: ["10:15", "15:20", "20:25"],
    topic_rotation: [
      { pillar: "3D и материалы", query: "liquid glass 3D prompt", layout: "top_light_editorial" },
      { pillar: "Портрет", query: "editorial portrait AI prompt", layout: "reference_v2" },
      { pillar: "Предметная съёмка", query: "AI product photography prompt", layout: "top_light_editorial" },
      { pillar: "Мода", query: "fashion campaign AI prompt", layout: "reference_v2" },
      { pillar: "Beauty", query: "beauty cosmetic photography prompt", layout: "reference_v2" },
      { pillar: "Сюрреализм", query: "surreal cinematic AI prompt", layout: "reference_v2" },
    ],
  },
  hosting: {
    directory: "pins",
    raw_directory: "pins/raw",
    prompts_directory: "prompts",
    public_base_url: "https://webolruwork-coder.github.io/musya-pin-assets",
  },
  publishing: {
    provider: "pinterest_api_v5",
    brand: "musya_gpt",
    blog_id: 6880455,
  },
};

test("buildTargetUrl creates lowercase UTM link to musya.app/p/<slug>", () => {
  const url = buildTargetUrl(SAMPLE_CONFIG, "2026-12-19-glass-icon", "3D и материалы");
  assert.equal(
    url,
    "https://musya.app/p/2026-12-19-glass-icon?utm_source=pinterest&utm_medium=organic_pin&utm_campaign=3d_liquid_glass&utm_content=2026-12-19-glass-icon",
  );
});

test("createManifest assigns pillar SEO board, model, and prompt mini-page URL", () => {
  const manifest = createManifest({
    id: "2026-12-19-slot-01-liquid-glass",
    query: "liquid glass 3D prompt",
    config: SAMPLE_CONFIG,
    production: {
      target_date: "2026-12-19",
      slot_index: 1,
      planned_at_local: "2026-12-19T10:15:00",
      pillar: "3D и материалы",
      layout: "top_light_editorial",
    },
  });
  assert.equal(manifest.publishing.board, "3D и Liquid Glass промпты");
  assert.equal(manifest.content.recommended_model, "Nano Banana Pro");
  assert.equal(manifest.content.layout, "top_light_editorial");
  assert.match(manifest.publishing.target_url, /https:\/\/musya\.app\/p\/2026-12-19-slot-01-liquid-glass\?/);
  assert.match(manifest.publishing.target_url, /utm_source=pinterest/);
});

test("productionSlots rotates 3 daily slots across larger topic pool on consecutive days", () => {
  const day1 = productionSlots(SAMPLE_CONFIG, "2026-12-19");
  const day2 = productionSlots(SAMPLE_CONFIG, "2026-12-20");
  assert.equal(day1.length, 3);
  assert.equal(day2.length, 3);
  assert.notDeepEqual(
    day1.map((s) => s.query),
    day2.map((s) => s.query),
  );
});

test("validateManifest passes when public_saves is null on e1 Pinterest cards if require_public_saves is false", async () => {
  const manifest = createManifest({
    id: "2026-12-19-test-e1-validation",
    query: "liquid glass 3D prompt",
    config: SAMPLE_CONFIG,
    production: { slot_index: 1, pillar: "3D и материалы" },
  });
  manifest.content.prompt_ru = "Объёмная прозрачная 3D-закладка из жидкого стекла на светлом столе.";
  manifest.content.title_ru = "Стеклянная 3D-закладка — промпт";
  manifest.content.description_ru = "Готовый промпт для 3D-рендера из жидкого стекла.";
  manifest.content.keywords_ru = ["3d промпт", "liquid glass"];
  manifest.search.reference_urls = ["https://www.pinterest.com/pin/e1_unique_test_ref_999999/"];
  manifest.assets.final_image = "19-glass-folder-pin.png"; // existing 1024x1536? Let's use pins/2026-09-22-liquid-glass-bookmark.png (1000x1500)
  manifest.assets.final_image = "pins/2026-09-22-liquid-glass-bookmark.png";
  manifest.research_evidence = {
    source: "Pinterest public global search",
    global_query: "liquid glass 3D prompt",
    global_search_report: "factory/research/2026-12-19/search.json",
    posts_analyzed: 20,
    reference_images_reviewed: 3,
    selected_reference: {
      url: "https://www.pinterest.com/pin/e1_unique_test_ref_999999/",
      title: "Glass icon",
      public_saves: null,
      search_rank: 2,
    },
    transferred_features: ["светлый фон", "радужная каустика", "крупный объект"],
    deliberate_changes: ["новая форма закладки"],
  };

  const result = await validateManifest(manifest, SAMPLE_CONFIG);
  assert.equal(result.passed, true, `Expected validation to pass, errors: ${result.errors.join(", ")}`);
});

test("reference_v2 SVG shows short teaser with ellipsis and full-prompt-in-Musya CTA pill", () => {
  const svg = makeSvg({
    sourceImage: "/tmp/source.png",
    prompt: "Крупный портрет с жесткой прямой вспышкой, мокрые пряди волос, узкие черные очки, честная фактура кожи и глубокие тени студийного фона",
    layout: "reference_v2",
  });
  assert.match(svg, /полный промпт в Мусе -&gt; musya\.app/);
  assert.match(svg, /\.\.\.<\/tspan>/);
  assert.doesNotMatch(svg, /глубокие тени студийного фона/);
  assert.match(svg, /id="ref-scrim"/);
});

test("top_light_editorial SVG truncates prompt to teaser with ellipsis and includes CTA pill", () => {
  const svg = makeSvg({
    sourceImage: "/tmp/source.png",
    prompt: "Скульптурная папка из густого прозрачного жидкого стекла на светлом молочном студийном столе с радужной каустикой и мягкими бликами",
    layout: "top_light_editorial",
  });
  assert.match(svg, /id="top-light"/);
  assert.match(svg, /@musya_gpt/);
  assert.match(svg, /\.\.\.<\/tspan>/);
  assert.match(svg, /полный промпт в Мусе -&gt; musya\.app/);
});

test("buildPromptPagePayload and Pinterest export produce clean JSON, CSV, and API v5 payload", () => {
  const manifest = createManifest({
    id: "2026-12-19-slot-01-glass",
    query: "liquid glass 3D prompt",
    config: SAMPLE_CONFIG,
    production: {
      target_date: "2026-12-19",
      slot_index: 1,
      planned_at_local: "2026-12-19T10:15:00",
      pillar: "3D и материалы",
    },
  });
  manifest.content.title_ru = "Стеклянная 3D-закладка с радужными бликами";
  manifest.content.description_ru = "Готовый промпт для 3D-иконки из жидкого стекла.";
  manifest.content.prompt_ru = "Объёмная закладка из жидкого стекла на молочном столе.";
  manifest.content.keywords_ru = ["промпт", "3d стекло"];
  manifest.assets.media_url = "https://webolruwork-coder.github.io/musya-pin-assets/pins/2026-12-19-slot-01-glass.png";
  manifest.assets.raw_media_url = "https://webolruwork-coder.github.io/musya-pin-assets/pins/raw/2026-12-19-slot-01-glass.png";

  const pageJson = buildPromptPagePayload(manifest, SAMPLE_CONFIG);
  assert.equal(pageJson.hasOverlayOnImage, false);
  assert.equal(pageJson.cleanImageUrl, manifest.assets.raw_media_url);
  assert.ok(pageJson.tweaks.length >= 3);

  const csvRow = buildCsvRow(manifest, SAMPLE_CONFIG);
  const csvText = serializeCsv([csvRow]);
  assert.match(csvText, /3D и Liquid Glass промпты/);
  assert.match(csvText, /utm_source=pinterest/);

  const apiPayload = buildPinterestApiPinPayload(manifest, SAMPLE_CONFIG, "board_123");
  assert.equal(apiPayload.board_id, "board_123");
  assert.equal(apiPayload.media_source.source_type, "image_url");
  assert.match(apiPayload.link, /https:\/\/musya\.app\/p\/2026-12-19-slot-01-glass/);
});


test("sanitizeRussianStyle removes forbidden typography and hard-sign words", () => {
  const cleaned = sanitizeRussianStyle("Предметная съёмка — «объёмный объект» в объектив");
  assert.equal(/[\u2014\u00ab\u00bb\u0451\u0401\u044a\u042a]/u.test(cleaned), false);
  assert.match(cleaned, /фотосессия/);
  assert.match(cleaned, /скульптурный предмет/);
});

test("buildRssItem and selectReleasedItemsForBoard produce valid Pinterest RSS 2.0 with min 1 item per board", () => {
  assert.equal(BOARD_RSS_FEEDS.length, 6);
  const manifest = createManifest({
    id: "2026-12-25-slot-01-glass",
    query: "liquid glass 3D prompt",
    config: SAMPLE_CONFIG,
    production: {
      target_date: "2026-12-25",
      slot_index: 1,
      planned_at_local: "2026-12-25T10:15:00",
      pillar: "3D и материалы",
    },
  });
  manifest.content.title_ru = "Стеклянный 3D-флакон с каустикой - промпт";
  manifest.content.description_ru = "Готовый промпт для генерации в Musya GPT.";
  const futurePlannedMs = Date.parse("2026-12-25T07:15:00Z");
  const item = buildRssItem({
    manifest,
    config: SAMPLE_CONFIG,
    siteOrigin: "https://musya.app",
    imageBaseUrl: "https://musya.app/pinterest-pins",
    imageLengthBytes: 1234567,
    plannedMs: futurePlannedMs,
  });

  // Even when plannedMs is in the future, minPerBoard=1 seeds the feed with 1 valid item so Pinterest validator accepts it
  const released = selectReleasedItemsForBoard({
    allBoardItems: [item],
    nowMs: Date.parse("2026-12-22T14:00:00Z"),
    minPerBoard: 1,
  });
  assert.equal(released.length, 1);

  const xml = buildRssChannelXml({
    title: "Musya GPT - 3D",
    description: "Лента пинов",
    feedUrl: "https://musya.app/pinterest-rss/3d-liquid-glass.xml",
    items: released,
    nowMs: Date.parse("2026-12-22T14:00:00Z"),
  });
  assert.match(xml, /<rss version="2\.0"/);
  assert.match(xml, /https:\/\/musya\.app\/p\/2026-12-25-slot-01-glass/);
  assert.match(xml, /https:\/\/musya\.app\/pinterest-pins\/2026-12-25-slot-01-glass\.png/);
  assert.match(xml, /width="1000" height="1500"/);
});
