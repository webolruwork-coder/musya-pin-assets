# Pinterest Content Factory v2 (`musya-pin-assets`)

Локальный контент-завод пинов для `@musya_gpt` (`https://www.pinterest.com/musya_gpt/`) с индивидуальной мини-страницей `https://musya.app/p/<slug>` и раскрытием полного промпта внутри генератора Муси.

## Ключевые правила Factory v2
- **Каденс без спам-фильтра**: старт с **3 пинов/день** (`10:15`, `15:20`, `20:25` МСК) с пресетами масштабирования `3 -> 5 -> 8` в `factory/config.json`.
- **Анти-слоп и калибровка вкуса (`factory/taste-profile.json`)**: полнокадровая журнальная композиция `2:3` от края до края без искусственных пустых полей сверху, жесткая вспышка или направленный студийный свет, честная микрофактура кожи, ткани, воды и оптического стекла.
- **Механика тизера с многоточием**:
  - на обложке пина (`1000x1500`) печатается только интригующее начало промпта (2 строки + `...`) и нижняя плашка `полный промпт в Мусе -> musya.app`;
  - на мини-странице `https://musya.app/p/<id>` также показано только начало с многоточием и чипы быстрой настройки ("Со своим лицом", смена цвета или предмета), а полный текст промпта автоматически открывается в поле ввода чата `musya.app/images` после бесплатной регистрации.
- **Публикация без лимита Metricool Free**: `npm run factory:publish-pinterest` формирует готовый **Pinterest Bulk CSV** (`--mode csv`) и поддерживает прямой **Pinterest API v5** (`--mode api`, `dry-run` по умолчанию) с распределением по 6 SEO-доскам и строчными `utm_*`.

## Быстрый старт

```bash
npm test
npm run factory:init

# 1. Засеять день (3 слота: 10:15, 15:20, 20:25 МСК)
npm run factory:seed-day -- --date 2026-12-22
npm run factory:day-plan -- --date 2026-12-22

# 2. Отрендерить обложку 1000x1500 с тизером и прогнать quality gate
npm run factory:render -- <run-id>
npm run factory:validate -- <run-id>

# 3. Экспортировать JSON мини-страниц (/p/<slug>) и чистые исходники (pins/raw/)
npm run factory:export-pages

# 4. Обновить витрину и подготовить CSV или API dry-run
npm run factory:review
npm run factory:publish-pinterest -- --mode csv --date 2026-12-22,2026-12-23,2026-12-24
npm run factory:publish-pinterest -- --mode api --id <run-id>
```

## 6 SEO-досок Pinterest (`config.json -> boards_by_pillar`)
- `Портрет` -> `ИИ-фотосессии и портреты` (`utm_campaign=ai_portraits`)
- `Предметная фотосессия` -> `Нейрофотосессия товаров · WB и Ozon` (`utm_campaign=product_ecom`)
- `3D и материалы` -> `3D и Liquid Glass промпты` (`utm_campaign=3d_liquid_glass`)
- `Beauty` -> `Beauty-макро и косметика в ИИ` (`utm_campaign=beauty_macro`)
- `Мода` -> `Fashion и рекламные кампейны в ИИ` (`utm_campaign=fashion_editorial`)
- `Сюрреализм` -> `Концептуальный AI-арт и постеры` (`utm_campaign=concept_art`)
