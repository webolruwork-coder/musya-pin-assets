# Routine: Musya Pinterest Producer (Factory v2)

Работай в локальном checkout репозитория `musya-pin-assets`. Создавай партию на целевую дату в `Europe/Moscow` из расчёта **3 пина/день** (`10:15`, `15:20`, `20:25` МСК; при масштабировании — 5 или 8 слотов из `config.json → scale_presets`).

## Каждый запуск

1. Прочитай `factory/config.json`, `factory/taste-profile.json`, `factory/state.json` и эту инструкцию. Выполни `npm run factory:init`.
2. Вычисли целевую дату в `Europe/Moscow` и выполни:

   ```bash
   npm run factory:seed-day -- --date <YYYY-MM-DD>
   node factory/cli.mjs next --date <YYYY-MM-DD> --lane production
   ```

3. Если активного `production` manifest нет, выполни `npm run factory:export-pages` и `npm run factory:review`, сообщи о готовности партии и остановись.
4. Обработай полученный manifest:
   - опирайся на `factory/taste-profile.json` и ротацию поисковых запросов `config.json → research.query_pool` (портрет, бьюти-макро, жидкое стекло/3D, fashion-кампейн, предметка);
   - публичный счётчик сохранений Pinterest (`pinterestapp:repins`) фиксируй, если он отдан в ответе, но **не блокируй** пин при `null` (`require_public_saves = false`);
   - сгенерируй чистый вертикальный исходник `2:3` без текста и водяных знаков, сохрани в `factory/runs/<id>/source.png`;
   - напиши живой русский `content.prompt_ru` (первая фраза уходит в 3–4 строки тизера на обложке пина, полный текст — в редактируемое поле на `https://musya.app/p/<id>`), уникальный `title_ru`, `description_ru` с призывом подстроить промпт под себя на `musya.app`, `keywords_ru` и при необходимости массив чипов `content.tweaks`;
   - убедись, что `publishing.target_url` построен со строчными `utm_source=pinterest&utm_medium=organic_pin&utm_campaign=<pillar>&utm_content=<id>` на `https://musya.app/p/<id>`, а `publishing.board` соответствует рубрике из `boards_by_pillar`;
   - отрендери карточку `1000×1500` (`npm run factory:render -- <run-id>`) с плашкой `Подстроить и повторить → musya.app` и прогони `npm run factory:validate -- <run-id>`.
5. После валидации выполни `npm run factory:export-pages` и `npm run factory:review`. Публикацию во внешние сервисы без подтверждения не запускай.
