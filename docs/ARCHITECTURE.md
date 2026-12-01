# Архитектура проекта HYDRA

HYDRA спроектирована как монолитный TypeScript-пакет с двумя точками входа (**Electron Desktop** и **Ink CLI/TUI**) поверх единого общего ядра в `src/lib/`.

---

## Общая структура модулей

```text
src/
├── cli.tsx                     # Точка входа CLI/TUI (alt-screen, SGR-мышь, парсинг аргументов)
├── app.tsx                     # TUI-интерфейс на React + Ink
├── theme.ts                    # Палитры тем оформления (auto / light / dark)
├── components/                 # Переиспользуемые TUI-компоненты Ink и тесты панелей
├── desktop/                    # Десктопное приложение Electron
│   ├── main.ts                 # Главный процесс: BrowserWindow, IPC, таймеры автообновления
│   ├── preload.ts              # Изолированный мост contextBridge (window.hydra)
│   ├── types.ts                # Контракты IPC-каналов и TypeScript-типы
│   └── renderer/               # Статический UI окна (index.html, styles.css, app.js)
└── lib/                        # Общее ядро (Desktop + CLI)
    ├── ytdlp.ts                # Поиск/загрузка yt-dlp и ffmpeg, probe, buildChoices, download
    ├── updater.ts              # Фоновая проверка релизов yt-dlp на GitHub и атомарное обновление
    ├── settings.ts             # Чтение и запись ~/.config/hydra/settings.json
    ├── history.ts              # История последних 50 URL в ~/.config/hydra/history.json
    ├── platforms.ts            # Определение площадки и валидация HTTP/HTTPS URL
    ├── format.ts               # Форматирование байтов, скорости, длительности, ETA и путей
    ├── args.ts                 # Парсер аргументов CLI
    ├── clipboard.ts            # Чтение буфера обмена для CLI
    ├── click-map.ts            # Hit-testing кликов мыши по кадрам TUI
    └── use-mouse-click.ts      # React-хук обработки SGR-кликов
```

---

## Модель безопасности Electron

Десктопный клиент изолирует интерфейс пользователя от Node.js и файловой системы:

1. **Изоляция рендерера** (`src/desktop/main.ts`):
   - `contextIsolation: true`
   - `nodeIntegration: false`
   - `sandbox: true`
2. **Строгий `Content-Security-Policy`** (`src/desktop/renderer/index.html`): запрещены сторонние скрипты и неконтролируемые сетевые загрузки.
3. **Запрет навигации**: обработчики `will-navigate` и `setWindowOpenHandler` отклоняют любые переходы и всплывающие окна.
4. **Безопасный IPC-контракт**:
   - В renderer пробрасывается только типизированный объект `window.hydra` через `contextBridge`.
   - При запуске скачивания из renderer передаётся лишь числовой индекс `choiceIndex` из последнего результата `probe`, а не произвольные флаги командной строки `yt-dlp`.
   - `REVEAL_FILE` проверяет совпадение пути с последним реально скачанным файлом (`lastFilepath`).

---

## Контракт IPC (`src/desktop/types.ts`)

| Канал | Направление | Назначение |
| ----- | ----------- | ---------- |
| `hydra:get-init` | Renderer → Main | Получение версии, настроек, истории и URL из буфера |
| `hydra:check-clipboard` | Renderer → Main | Повторная проверка буфера обмена на URL |
| `hydra:pick-folder` | Renderer → Main | Диалог выбора папки сохранения и запись в `settings.json` |
| `hydra:set-theme` | Renderer → Main | Валидация и сохранение темы (`auto`/`light`/`dark`) |
| `hydra:probe` | Renderer → Main | Поиск/установка `yt-dlp`, анализ ссылки и возврат форматов |
| `hydra:download` | Renderer → Main | Скачивание выбранного `choiceIndex` в `outDir` |
| `hydra:cancel` | Renderer → Main | Прерывание активного `AbortController` |
| `hydra:reveal-file` | Renderer → Main | Показать последний скачанный файл в Finder / Проводнике |
| `hydra:open-folder` | Renderer → Main | Открыть текущую папку сохранения |
| `hydra:probe-status` | Main → Renderer | Промежуточный статус подготовки/анализа |
| `hydra:download-progress` | Main → Renderer | Процент, размер, скорость и ETA загрузки |
| `hydra:download-processing` | Main → Renderer | Статус постобработки (`ffmpeg` merge / MP3) |
| `hydra:download-refreshing` | Main → Renderer | Повторная загрузка при устаревшей прямой ссылке |
| `hydra:update-status` | Main → Renderer | Фаза фонового обновления `yt-dlp` (`checking`, `downloading`, `updated`, `restarting`, `idle`) |

---

## Жизненный цикл бинарников и автообновление

### Поиск `yt-dlp` (`src/lib/ytdlp.ts`)

1. Управляемый бинарник HYDRA: `~/.hydra/bin/yt-dlp` (или `yt-dlp.exe` на Windows).
2. Системные пути: `yt-dlp` в `PATH`, `/opt/homebrew/bin/yt-dlp`, `/usr/local/bin/yt-dlp`.
3. Если ничего не найдено — скачивание актуального standalone-релиза с GitHub (`yt-dlp_macos` / `yt-dlp_linux` / `yt-dlp.exe`) во временный файл, проверка `--version` и атомарное переименование.

### Поиск `ffmpeg`

1. Системный `ffmpeg` (`PATH`, `/opt/homebrew/bin/ffmpeg`, `/usr/local/bin/ffmpeg`).
2. Запасной вариант — встроенный бинарник из пакета `ffmpeg-static` (распаковывается из `asar` через `asarUnpack` в собранном `.app`).

### Фоновое обновление (`src/lib/updater.ts`)

- Запускается в Electron через **3 секунды** после старта и повторяется каждые **6 часов**.
- Сначала проверяет тег последнего релиза через `HEAD https://github.com/yt-dlp/yt-dlp/releases/latest` (без расхода лимитов GitHub REST API), с fallback на `https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest`.
- Сравнивает версии через `compareVersions()`, при необходимости скачивает и верифицирует новую версию, сохраняет состояние в `~/.config/hydra/updater.json`.
- Если на момент завершения обновления нет активного `probe`/`download`, запускает `triggerAutoRestart()` через `1.8` секунды; если задача активна — откладывает перезапуск до её завершения.

---

## Сборка и тестирование

- **Сборка (`tsup.config.ts`)**:
  - `dist/cli.js` (ESM + shebang `#!/usr/bin/env node`)
  - `dist/desktop/main.js` (ESM, `electron` и `ffmpeg-static` как external, копирует `src/desktop/renderer/` в `dist/desktop/renderer/`)
  - `dist/desktop/preload.cjs` (CJS для Electron preload)
- **Упаковка (`package.json` → `build`)**: `electron-builder` собирает нативные сборки macOS для Apple Silicon (`arm64`: `release/mac-arm64/HYDRA.app`, `release/HYDRA-1.0.0-arm64.dmg`) и Intel (`x64`: `release/mac/HYDRA.app`, `release/HYDRA-1.0.0.dmg`). Хук [scripts/before-pack.cjs](../scripts/before-pack.cjs) перед упаковкой проверяет архитектуру `node_modules/ffmpeg-static/ffmpeg` через `lipo -archs` и при кросс-сборке автоматически загружает бинарник `ffmpeg` под целевую архитектуру (`darwin-arm64` / `darwin-x64`).
- **Тесты (`npm test`)**: `tsx --test src/**/*.test.ts` проверяет парсер CLI-аргументов, палитры тем, сохранение настроек, хит-тестинг панелей TUI и сравнение версий/тегов `updater.ts`.
