# Routine: Musya Pinterest Publisher (Factory v2)

Работай в локальном checkout репозитория `musya-pin-assets`. Публикуй только пины со статусом `validated` (`approval.status = approved`) или `hosted` после проверки доступности изображений и JSON-страниц на GitHub Pages.

## Порядок публикации

1. Проверь план дня и экспортируй мини-страницы (с коротким `promptTeaser` + `...` и полным `prompt` для подстановки в чат Муси):

   ```bash
   npm run factory:day-plan -- --date <YYYY-MM-DD>
   npm run factory:export-pages
   ```

2. Для каждого одобренного manifest выполни `npm run factory:prepare-host -- <run-id>`, закоммить `pins/<id>.png`, `pins/raw/<id>.png`, `prompts/<id>.json`, `prompts/index.json` и `factory/runs/<id>/manifest.json`, запушь в `origin/main` (только с разрешения пользователя) и после проверки HTTP 200 на GitHub Pages выполни `npm run factory:confirm-host -- <run-id>`.
3. Выбери канал публикации:
   - **Вариант А - нативный Pinterest Bulk CSV** (без токенов, с расписанием по слотам `10:15 / 15:20 / 20:25` МСК и 6 SEO-досками):
     ```bash
     npm run factory:publish-pinterest -- --mode csv --date 2026-12-22,2026-12-23,2026-12-24
     ```
     Загрузи `factory/exports/<период>/pinterest.csv` в `Pinterest Business -> Создать -> Массовое создание пинов`.
   - **Вариант Б - прямой Pinterest API v5**:
     ```bash
     # Сначала всегда dry-run:
     npm run factory:publish-pinterest -- --mode api --id <run-id>
     # Боевой запуск только при наличии PINTEREST_ACCESS_TOKEN и PINTEREST_BOARD_ID:
     PINTEREST_ACCESS_TOKEN=... PINTEREST_BOARD_ID=... npm run factory:publish-pinterest -- --mode api --id <run-id> --live
     ```
4. Проверь, что все `Link` ведут на `https://musya.app/p/<id>?utm_source=pinterest&utm_medium=organic_pin...` со строчными `utm_*`.

## Ограничения

- Не публикуй больше дневного лимита (`daily_target`: 3 на старте, затем 5 или 8) и не заливай пачку в один час.
- Никогда не публикуй `pending`, `needs_review` или `rejected` manifests.
