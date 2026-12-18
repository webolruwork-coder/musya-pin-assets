# Pinterest Content Factory v2 (`musya-pin-assets`)

Локальный контент-завод пинов для `@musya_gpt` (`https://www.pinterest.com/musya_gpt/`) с индивидуальной мини-страницей промпта `https://musya.app/p/<slug>` под каждый пин.

## Что изменилось в Factory v2
- **Каденс без спам-фильтра**: старт с **3 пинов/день** (`10:15`, `15:20`, `20:25` МСК) с готовыми пресетами масштабирования `3 → 5 → 8` в `factory/config.json` (`scale_presets`).
- **Вкусовой фильтр ручных хитов (`factory/taste-profile.json`)**: отбор тем и визуалов по паттернам лучших ручных пинов Наталии (кинематографичный свет, тактильное макро/стекло, живая текстура кожи, fashion-кампейн, предметная съёмка) + ротация 12 поисковых запросов вместо одного слова `"промпт"`.
- **Устойчивость к скрытым счётчикам Pinterest**: `require_public_saves = false` — завод не падает в `needs_review`, когда Pinterest скрывает `pinterestapp:repins` за `e1_`-идентификаторами.
- **Обложка пина v2 (`1000×1500`)**: интригующий тизер начала промпта (3–4 строки в стиле рынка RU-Pinterest) + заметная плашка-кнопка `Подстроить и повторить → musya.app`.
- **Связка «Пин → Мини-страница → Генератор Муси»**:
  - каждый пин ведёт на `https://musya.app/p/<id>?utm_source=pinterest&utm_medium=organic_pin&utm_campaign=<pillar>&utm_content=<id>` (строго строчные `utm_*`);
  - `npm run factory:export-pages` собирает `prompts/<id>.json`, `prompts/index.json` и чистый кадр `pins/raw/<id>.png` без текстовой плашки для ISR-маршрута `musya.app/p/[slug]`.
- **Публикация без лимита Metricool Free (50 постов/мес)**: `npm run factory:publish-pinterest` поддерживает прямой **Pinterest API v5** (`--mode api`, `dry-run` по умолчанию) и экспорт **Pinterest Bulk CSV** (`--mode csv`, до 200 строк + одиночные CSV по дням) с распределением по 6 SEO-доскам.

## Быстрый старт

```bash
npm test
npm run factory:init

# 1. Засеять день (3 слота: 10:15, 15:20, 20:25 МСК)
npm run factory:seed-day -- --date 2026-12-19
npm run factory:day-plan -- --date 2026-12-19

# 2. Отрендерить обложку 1000x1500 и прогнать quality gate
npm run factory:render -- <run-id>
npm run factory:validate -- <run-id>

# 3. Экспортировать JSON мини-страниц (/p/<slug>) и чистые исходники (pins/raw/)
npm run factory:export-pages

# 4. Обновить визуальную витрину и подготовить очередь публикации (CSV или API dry-run)
npm run factory:review
npm run factory:publish-pinterest -- --mode csv --date 2026-12-19
npm run factory:publish-pinterest -- --mode api --date 2026-12-19
```

## Статусы manifest

```text
queued → research_ready → concept_ready → generated → rendered
       → validated → hosted → scheduled → published
```

`needs_review` и `failed` — боковые состояния. Команда перехода разрешает только следующий линейный статус; повтор того же статуса идемпотентен.

## 6 SEO-досок Pinterest (`config.json → boards_by_pillar`)
- `Портрет` → `ИИ-фотосессии и портреты` (`utm_campaign=ai_portraits`)
- `Предметная съёмка` → `Нейрофотосессия товаров · WB и Ozon` (`utm_campaign=product_ecom`)
- `3D и материалы` → `3D и Liquid Glass промпты` (`utm_campaign=3d_liquid_glass`)
- `Beauty` → `Beauty-макро и косметика в ИИ` (`utm_campaign=beauty_macro`)
- `Мода` → `Fashion и рекламные кампейны в ИИ` (`utm_campaign=fashion_editorial`)
- `Сюрреализм` → `Концептуальный AI-арт и постеры` (`utm_campaign=concept_art`)
