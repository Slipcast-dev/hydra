# Архитектура проекта HYDRA

HYDRA спроектирована как монолитный TypeScript-пакет с двумя точками входа (**Electron Desktop** и **Ink CLI/TUI**) поверх единого общего ядра в `src/lib/`. Десктопный установщик macOS ориентирован на **macOS 15.0+** и **Apple Silicon (`arm64`: M1 / M2 / M3 / M4 / M5)**.

---

## Общая структура модулей

```text
src/
├── cli.tsx                     # Точка входа CLI/TUI (alt-screen, SGR-мышь, парсинг аргументов)
├── app.tsx                     # TUI-интерфейс на React + Ink
├── theme.ts                    # Палитры тем оформления (auto / light / dark)
├── components/                 # Переиспользуемые TUI-компоненты Ink и тесты панелей
├── desktop/                    # Десктопное приложение Electron
│   ├── main.ts                 # Главный процесс: BrowserWindow, single-instance, IPC, таймеры автообновления
│   ├── preload.ts              # Изолированный мост contextBridge (window.hydra)
│   ├── types.ts                # Контракты IPC-каналов и TypeScript-типы
│   └── renderer/               # Статический UI окна (index.html, styles.css, app.js без innerHTML)
└── lib/                        # Общее ядро (Desktop + CLI)
    ├── ytdlp.ts                # Поиск/загрузка yt-dlp с SHA-256, мемоизация ffmpeg, probe, download, очистка temp
    ├── updater.ts              # Фоновая проверка релизов yt-dlp на GitHub, парсинг SHA2-256SUMS
    ├── settings.ts             # Атомарное чтение/запись ~/.config/hydra/settings.json (0600)
    ├── history.ts              # Атомарная история последних 50 URL в ~/.config/hydra/history.json (0600)
    ├── platforms.ts            # Валидация URL (http/https без credentials) и определение площадки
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
   - Блокировка всех веб-разрешений через `session.defaultSession.setPermissionRequestHandler` и `setPermissionCheckHandler`.
   - Защита от параллельного запуска нескольких экземпляров через `app.requestSingleInstanceLock()`.
2. **Строгий `Content-Security-Policy`** (`src/desktop/renderer/index.html`):
   - `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`
   - Превью-обложки принимаются только по `https:` и загружаются с `referrerpolicy="no-referrer"`.
   - Рендерер (`src/desktop/renderer/app.js`) не использует `.innerHTML` — весь DOM строится через `document.createElement`, `textContent` и `replaceChildren()`.
3. **Запрет навигации**: обработчики `will-navigate` и `setWindowOpenHandler` отклоняют любые переходы и всплывающие окна.
4. **Безопасный IPC-контракт**:
   - Каждый `ipcMain.handle` проверяет доверенный источник (`assertTrustedSender`: совпадение `mainWindow.webContents` и `file://` URL `renderer/index.html`).
   - В renderer пробрасывается только типизированный объект `window.hydra` через `contextBridge`.
   - При запуске скачивания передаётся лишь числовой индекс `choiceIndex` из последнего результата `probe`, а дочерний `yt-dlp` запускается с `--no-exec` и терминатором `--`.
   - `REVEAL_FILE` проверяет совпадение пути с последним реально скачанным файлом (`lastFilepath`).

---

## Контракт IPC (`src/desktop/types.ts`)

| Канал | Направление | Назначение |
| ----- | ----------- | ---------- |
| `hydra:get-init` | Renderer → Main | Получение версии, настроек, истории и URL из буфера |
| `hydra:check-clipboard` | Renderer → Main | Повторная проверка буфера обмена на URL |
| `hydra:pick-folder` | Renderer → Main | Диалог выбора папки сохранения и атомарная запись в `settings.json` |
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

## Жизненный цикл бинарников, временных файлов и автообновление

### Поиск и верификация `yt-dlp` (`src/lib/ytdlp.ts`)

1. Управляемый бинарник HYDRA: `~/.hydra/bin/yt-dlp` (`0700` директория).
2. Системные пути: `yt-dlp` в `PATH`, `/opt/homebrew/bin/yt-dlp`, `/usr/local/bin/yt-dlp`.
3. Если бинарник не найден или устарел — загружается манифест `SHA2-256SUMS` и standalone-релиз с GitHub (`yt-dlp_macos` / `yt-dlp_linux` / `yt-dlp.exe`) во временный файл (`0600`), проверяется SHA-256 хеш через `timingSafeEqual` **до** выдачи прав `0755` и запуска `--version`, после чего файл атомарно переименовывается.
4. Все дочерние процессы `yt-dlp` (`probe` и `download`) учитываются в `activeChildren` и завершаются при выходе; потоки декодируются через `setEncoding('utf8')` с ограничением буферов.

### Поиск и мемоизация `ffmpeg`

`resolveFfmpeg()` проверяет:
1. Системный `ffmpeg` (`PATH`, `/opt/homebrew/bin/ffmpeg`, `/usr/local/bin/ffmpeg`).
2. Запасной вариант — встроенный нативный `arm64`-бинарник из `ffmpeg-static` (распаковывается из `asar` через `asarUnpack`).

Успешный результат кэшируется в памяти, чтобы не вызывать `ffmpeg -version` при каждой загрузке.

### Временные файлы `probe`

- При анализе ссылки метаданные `-J` сохраняются в приватный каталог `os.tmpdir()/hydra-probe-*` (`0700`, файл `info.json` с правами `0600`).
- `cleanupProbeInfo()` удаляет каталог после завершения скачивания, при старте нового анализа, отмене и выходе приложения.
- `cleanupStaleTempFiles()` при старте удаляет устаревшие (`> 1 часа`) временные файлы `hydra-probe-*`, `hydra-info-*` и незавершённые `.download`.

### Фоновое обновление (`src/lib/updater.ts`)

- Запускается в Electron через **3 секунды** после старта и повторяется каждые **6 часов**.
- Проверяет тег последнего релиза через `HEAD https://github.com/yt-dlp/yt-dlp/releases/latest` (с проверкой домена `github.com` и `https:`) и fallback на GitHub Releases API.
- Сравнивает версии через `compareVersions()`, при необходимости скачивает и верифицирует новую версию по SHA-256, атомарно сохраняет состояние в `~/.config/hydra/updater.json` (`0600`).
- Если нет активного `probe`/`download`, запускает `triggerAutoRestart()` через `1.8` секунды; иначе откладывает перезапуск до завершения задачи.

---

## Сборка и упаковка (macOS 15+ Apple Silicon)

- **Сборка (`tsup.config.ts`)**: `target: 'node20'`, `treeshake: true`:
  - `dist/cli.js` (ESM + shebang `#!/usr/bin/env node`)
  - `dist/desktop/main.js` (ESM, `electron` и `ffmpeg-static` как external, копирует `src/desktop/renderer/` в `dist/desktop/renderer/`)
  - `dist/desktop/preload.cjs` (CJS для Electron preload)
- **Упаковка (`npm run pack:mac`)**:
  - `scripts/before-pack.cjs` — запрещает не-`arm64` сборки на macOS, проверяет и при необходимости заменяет `ffmpeg-static` на чистый `darwin-arm64` бинарник, удаляет лишние README/примеры.
  - `electron-builder` собирает `HYDRA.app` с `LSMinimumSystemVersion = 15.0` и упаковывает в `ULFO` (LZFSE) образ `release/HYDRA-1.1.0-arm64.dmg`.
  - `scripts/after-pack.cjs` — проверяет `LSMinimumSystemVersion = 15.0`, чистую архитектуру `arm64` у `HYDRA` и `ffmpeg`, накладывает ad-hoc подпись (`codesign --force --deep --sign -`) и проверяет её (`codesign --verify --deep --strict`).
  - `scripts/pack-mac.mjs` — генерирует `release/SHA256SUMS.txt` и удаляет все промежуточные каталоги и файлы (`release/mac-arm64/`, `.blockmap`, `builder-*.yaml`).
- **Тесты (`npm test`)**: `tsx --test src/**/*.test.ts` проверяет парсер CLI-аргументов, палитры тем, приватные права и сохранение настроек, хит-тестинг панелей TUI, валидацию URL/платформ, сравнение версий и разбор `SHA2-256SUMS`.
