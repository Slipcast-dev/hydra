# История изменений

## Невыпущено

- Добавлено нативное приложение SwiftUI для Apple Silicon; терминальная версия сохранена.
- Локальная матрица macOS: Electron Intel 13+ и Swift ARM 15+; отменена отдельная сборка Electron ARM.
- Упаковщик проверяет входные файлы и сохраняет два образа с SHA-256.

Все заметные изменения в проекте HYDRA фиксируются в этом файле.
Формат основан на [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), нумерация версий соответствует [Semantic Versioning](https://semver.org/lang/ru/).

## [1.1.0] — 2026-12-02

### Изменено
- **Установщик macOS переведён на чистый Apple Silicon (`arm64` — M1 / M2 / M3 / M4 / M5) и macOS 15.0+ (Sequoia и новее)**:
  - В `Info.plist` задано `LSMinimumSystemVersion = 15.0`.
  - Сборка `.dmg` использует нативное сжатие Apple LZFSE (`ULFO`) и единый файл `HYDRA-1.1.0-arm64.dmg` + `SHA256SUMS.txt`.
  - Убраны устаревшие скрипты и артефакты Intel `x64`; добавлены хук `scripts/after-pack.cjs` (проверка `LSMinimumSystemVersion`, чистых `arm64`-бинарников и ad-hoc `codesign --verify --deep --strict`) и раннер `scripts/pack-mac.mjs` с автоочисткой промежуточных директорий и `.blockmap`.
- **Обновлена целевая среда сборки**: `Node.js >=20`, включён `treeshake: true` в `tsup.config.ts`.

### Безопасность
- **Криптографическая проверка `yt-dlp` по `SHA2-256SUMS`**: перед выдачей прав на запуск и выполнением скачанного бинарника проверяется его SHA-256 хеш через `timingSafeEqual` по официальному манифесту GitHub Releases.
- **Усиление Electron и IPC**:
  - Проверка доверенного источника (`event.senderFrame`) во всех IPC-обработчиках;
  - Полная блокировка веб-разрешений через `session.defaultSession.setPermissionRequestHandler` / `setPermissionCheckHandler`;
  - Строгий CSP (`default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`) и `referrerpolicy="no-referrer"` для превью;
  - Полный отказ от `.innerHTML` в `src/desktop/renderer/app.js`;
  - Превью-обложки ограничены строго протоколом `https:`, а URL-валидатор отклоняет встроенные учётные данные (`user:pass@`) и управляющие символы.
- **Изоляция аргументов и файлов**: передача `--no-exec` и терминатора `--` перед URL в `yt-dlp`, приватные права `0700`/`0600` и атомарная запись для конфигов, истории и временных файлов `probe`.

### Исправлено и оптимизировано
- **Автоочистка временных файлов**: метаданные `probe` сохраняются в приватную директорию `hydra-probe-*` (`0700`, файл `0600`) и автоматически удаляются после загрузки, отмены, нового анализа и выхода; на старте очищаются устаревшие временные файлы (`cleanupStaleTempFiles`).
- **Корректное декодирование UTF-8 потоков** (`setEncoding('utf8')`) в `ytdlp.ts` — устранено повреждение кириллических заголовков и JSON на границах чанков; добавлен сброс остатка буфера на `close` и лимиты памяти для `stdout`/`stderr`.
- **Точное определение и мемоизация `ffmpeg`** (`resolveFfmpeg()`) — исправлен флаг `hasFfmpeg` в `updater.ts` и убраны повторные проверки `ffmpeg -version` на каждую загрузку.
- **Защита от повторного запуска** (`app.requestSingleInstanceLock()`) и корректное завершение всех дочерних процессов `yt-dlp` (включая `probe`) при выходе.

## [1.0.0] — 2026-12-02

### Добавлено
- **Десктопное приложение Electron** (`540×640`) с поддержкой macOS, Windows и Linux, темами оформления (`Авто`, `Светлая`, `Тёмная`), выбором папки сохранения (`~/Downloads` по умолчанию) и историей последних 50 загрузок.
- **Консольный режим (CLI / TUI)** на базе React + Ink с поддержкой клавиатуры и кликов мышью (SGR), флагами `-o/--output`, `--theme`, `-h/--help`, `-v/--version` и автоопределением ссылки из буфера обмена (`Tab`).
- **Поддержка 1800+ площадок** через `yt-dlp` (YouTube, X/Twitter, Instagram, Threads, TikTok, Vimeo, Twitch, Reddit, Facebook и др.) с превью видео, оценкой размера и извлечением аудио в MP3 через встроенный `ffmpeg-static`.
- **Фоновое автообновление `yt-dlp`** (`src/lib/updater.ts`): проверка обновлений через 3 секунды после запуска и далее каждые 6 часов, атомарная загрузка и проверка бинарника, баннер статуса в окне и отложенный автоперезапуск при активной задаче.
- **Усиление безопасности Electron**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, строгий `Content-Security-Policy`, запрет произвольной навигации и новых окон, узкий IPC-мост `window.hydra` с передачей только индекса выбранного формата.
- **Сборка для macOS** через `electron-builder` и набор модульных тестов (`tsx --test`).
