# Routine: Musya Pinterest Producer (Factory v2)

Работай в локальном checkout репозитория `musya-pin-assets`. Создавай партию на целевую дату в `Europe/Moscow` из расчета **3 пина/день** (`10:15`, `15:20`, `20:25` МСК; при масштабировании - 5 или 8 слотов из `config.json -> scale_presets`).

## Каждый запуск

1. Прочитай `factory/config.json`, `factory/taste-profile.json`, `factory/state.json` и эту инструкцию. Выполни `npm run factory:init`.
2. Вычисли целевую дату в `Europe/Moscow` и выполни:

   ```bash
   npm run factory:seed-day -- --date <YYYY-MM-DD>
   node factory/cli.mjs next --date <YYYY-MM-DD> --lane production
   ```

3. Если активного `production` manifest нет, выполни `npm run factory:export-pages` и `npm run factory:review`, сообщи о готовности партии и остановись.
4. Обработай полученный manifest:
   - открой минимум два эталона из `factory/taste-profile.json` и визуально проверь живые референсы из `config.json -> search.query_pool`;
   - публичный счетчик сохранений Pinterest (`pinterestapp:repins`) фиксируй, если он отдан в ответе, но не блокируй пин при `null` (`require_public_saves = false`);
   - сгенерируй полнокадровый вертикальный исходник `2:3` от края до края без искусственных пустых полей сверху, без текста и без стоковых клише, сохрани в `factory/runs/<id>/source.png`;
   - напиши полный `content.prompt_ru` (на обложку пина и в открытую часть `https://musya.app/p/<id>` автоматически попадет только короткое начало на 2 строки с многоточием `...`, а весь текст раскроется в чате Муси), уникальный `title_ru`, `description_ru`, `keywords_ru` и массив чипов `content.tweaks`;
   - не используй длинное тире, кавычки-елочки, букву `е` с двумя точками и твердый знак;
   - отрендери карточку `1000x1500` (`npm run factory:render -- <run-id>`) с плашкой `полный промпт в Мусе -> musya.app`, визуально проверь исходник и карточку, затем прогони `npm run factory:validate -- <run-id>`.
5. После валидации выполни `npm run factory:export-pages` и `npm run factory:review`. Публикацию во внешние сервисы без подтверждения не запускай.
