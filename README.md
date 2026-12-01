<div align="center">

<img src="assets/banners/repo-banner.png" alt="HYDRA — Desktop & CLI Media Downloader" width="100%" />

<br/><br/>

<a href="https://github.com/Slipcast-dev/hydra/releases/latest"><img src="https://img.shields.io/github/v/release/Slipcast-dev/hydra?color=22d3ee&style=for-the-badge&label=Release" alt="Latest Release" /></a>
<a href="https://github.com/Slipcast-dev/hydra/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Slipcast-dev/hydra/ci.yml?branch=main&label=CI&style=for-the-badge" alt="CI Status" /></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/Slipcast-dev/hydra?color=0ea5e9&style=for-the-badge" alt="MIT License" /></a>
<img src="https://img.shields.io/badge/macOS_15%2B-Apple_Silicon_M1--M5-000000?style=for-the-badge&logo=apple&logoColor=white" alt="macOS 15+ Apple Silicon M1–M5" />
<img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20+" />
<img src="https://img.shields.io/badge/Electron-35-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron 35" />

<br/><br/>

**Компактное нативное десктопное приложение для macOS 15+ (Apple Silicon M1 / M2 / M3 / M4 / M5) и кроссплатформенный консольный загрузчик (CLI/TUI) для скачивания видео и аудио с YouTube, X/Twitter, Instagram, Threads, TikTok, Vimeo и ещё 1 800+ сайтов.**

Вставьте ссылку, выберите разрешение **MP4** или аудиодорожку **MP3** — готово. Без рекламы, всплывающих окон и сторонних веб-сервисов.

<br/>

[Возможности](#-возможности) · [Как пользоваться](#-как-пользоваться) · [Установка](#-установка) · [CLI и TUI](#-консольный-режим-cli--tui) · [Документация](#-документация) · [Скачать релиз](https://github.com/Slipcast-dev/hydra/releases/latest)

</div>

---

## ✨ Возможности

<p align="center">
  <img src="assets/banners/features-banner.svg" alt="Возможности HYDRA" width="100%" />
</p>

- **Нативное приложение под Apple Silicon (M1 / M2 / M3 / M4 / M5)** — компактное окно (`540×640`) для **macOS 15.0+ (Sequoia и новее)** без Rosetta 2, с нативным `arm64` `ffmpeg-static` и сжатием установщика `ULFO` (LZFSE).
- **Поддержка 1 800+ сайтов** — YouTube, YouTube Music, X/Twitter, Instagram, Threads, TikTok, Vimeo, Twitch, Reddit, Facebook и другие площадки на базе `yt-dlp`.
- **Превью и выбор качества** — отображает обложку, название, автора, длительность, доступные разрешения **MP4** с примерным размером файла, а также извлечение аудио в **MP3** через встроенный `ffmpeg-static`.
- **Определение буфера обмена** — автоматически находит скопированную ссылку и предлагает вставить её в один клик (или клавишей `Tab` в TUI).
- **Выбор папки сохранения** — по умолчанию используется `~/Downloads`, но можно выбрать любую папку (сохраняется между запусками) или передать `-o <папка>` в CLI.
- **История загрузок и темы** — хранит до 50 недавних URL; поддерживает темы `Авто` (следует системе), `Светлая` и `Тёмная`.
- **Фоновое автообновление `yt-dlp` с проверкой SHA-256** — проверяет свежие релизы через 3 секунды после запуска Electron-приложения и далее каждые 6 часов, сверяет бинарник с `SHA2-256SUMS`, верифицирует запуск и атомарно обновляет его (с отложенным автоперезапуском при активной задаче).
- **Полноценный CLI / TUI** — команда `hydra` для терминала (macOS / Windows / Linux) с поддержкой клавиатуры и кликов мышью.

---

## 🚀 Как пользоваться

<p align="center">
  <img src="assets/banners/workflow-banner.svg" alt="Как работает HYDRA — 3 простых шага" width="100%" />
</p>

### В десктопном приложении

1. Запустите **HYDRA** — если в буфере обмена уже есть ссылка, она определится автоматически.
2. Вставьте URL видео или аудио и нажмите **Enter** (при необходимости выберите папку сохранения).
3. Выберите нужное разрешение **MP4** или **MP3** — следите за скоростью и прогрессом, а по завершении откройте файл в Finder в один клик.

> Подробное руководство со всеми сценариями и разбором частых вопросов: [docs/USAGE.md](docs/USAGE.md).

---

## 📦 Установка

<p align="center">
  <img src="assets/banners/install-banner.svg" alt="Способы установки HYDRA" width="100%" />
</p>

### Требования

- **Готовый установщик macOS (`.dmg`)**: **macOS 15.0+ (Sequoia и новее)** на чипах **Apple Silicon (M1 / M2 / M3 / M4 / M5)**. Node.js и Python не требуются.
- **Запуск из исходников или CLI**: **Node.js 20+**.
- **`yt-dlp` и `ffmpeg` настраиваются автоматически**:
  - при первом запуске `HYDRA` сначала проверяет управляемый бинарник `~/.hydra/bin/yt-dlp`, затем системный (`PATH`, `/opt/homebrew/bin`, `/usr/local/bin`), а при отсутствии скачивает standalone-бинарник с проверкой `SHA2-256SUMS` в `~/.hydra/bin`;
  - `ffmpeg` ищется в системе (`PATH`, `/opt/homebrew/bin`, `/usr/local/bin`), а при отсутствии используется встроенный нативный `arm64` `ffmpeg-static`.

### Вариант 1: Готовый установщик для macOS 15+ (Apple Silicon M1–M5)

1. Перейдите на страницу [GitHub Releases](https://github.com/Slipcast-dev/hydra/releases/latest) и скачайте:
   - **`HYDRA-1.1.0-arm64.dmg`** — нативная `arm64`-сборка для чипов Apple M1 / M2 / M3 / M4 / M5 (macOS 15.0+, сжатие Apple LZFSE / `ULFO`).
2. *(Рекомендуется)* Скачайте `SHA256SUMS.txt` и проверьте контрольную сумму образа:
   ```sh
   shasum -a 256 -c SHA256SUMS.txt
   ```
3. Откройте `.dmg` и перетащите **HYDRA.app** в **Applications**.

> **Первый запуск на macOS:** сборка подписана локальной ad-hoc подписью без платного сертификата Apple Developer, поэтому при первом запуске откройте приложение через **Правый клик → Открыть** (или выполните `xattr -dr com.apple.quarantine /Applications/HYDRA.app`). Подробнее — в [docs/INSTALLATION.md](docs/INSTALLATION.md).

### Вариант 2: Запуск из исходников (macOS / Windows / Linux)

```sh
git clone https://github.com/Slipcast-dev/hydra.git
cd hydra
npm ci
npm run build
```

Запуск десктопного приложения:

```sh
npm run desktop
# или после сборки:
npm start
```

Сборка нативного `.dmg` для macOS 15+ (Apple Silicon `arm64`):

```sh
npm run pack:mac  # собирает release/HYDRA-1.1.0-arm64.dmg + release/SHA256SUMS.txt и очищает промежуточные файлы
npm run pack:dir  # собирает только распакованное release/mac-arm64/HYDRA.app
```

---

## ⌨️ Консольный режим (CLI / TUI)

Запуск из репозитория или глобально после `npm link`:

```sh
# Локальный запуск из собранного проекта
npm run cli
node dist/cli.js https://youtu.be/dQw4w9WgXcQ -o ~/Videos

# Глобальная установка команды hydra
npm link
hydra
```

Параметры CLI:

```sh
hydra [url]
  -o, --output <папка>  папка сохранения (по умолчанию из настроек или ~/Downloads)
  --theme <режим>       тема запуска: auto, light или dark
  -h, --help            показать справку
  -v, --version         показать версию
```

Горячие клавиши в TUI (также поддерживаются клики мышью):

| Клавиша | Действие |
| ------- | -------- |
| `Tab` | Вставить ссылку из буфера обмена |
| `↑` / `↓` | Выбор формата (MP4 / MP3) |
| `Enter` | Подтвердить / скачать |
| `Esc` | Назад / отменить |
| `^t` | Переключить тему (`auto` / `light` / `dark`) |
| `^c` | Выход |

---

## 🗂 Хранение данных и настройки

- `~/.hydra/bin/` (`0700`) — локально загруженный управляемый бинарник `yt-dlp`.
- `~/.config/hydra/settings.json` (`0600`) — выбранная папка сохранения (`outDir`) и тема (`themeMode`).
- `~/.config/hydra/history.json` (`0600`) — история последних 50 ссылок.
- `~/.config/hydra/updater.json` (`0600`) — время последней проверки/обновления `yt-dlp` и статус наличия `ffmpeg`.
- Временные метаданные анализа создаются в приватных каталогах `hydra-probe-*` (`0700`) и автоматически удаляются после завершения или отмены операции.

---

## 🔒 Безопасность Electron и ядра

- В `BrowserWindow` включены `contextIsolation: true`, `nodeIntegration: false` и `sandbox: true`.
- Все веб-разрешения заблокированы на уровне `session.defaultSession`, а все IPC-вызовы проверяют доверенный источник (`event.senderFrame`).
- Доступ к нативным возможностям предоставляется только через узкий мост `window.hydra` в `preload.cjs`; в `renderer` отсутствует `.innerHTML`, действует строгий CSP (`default-src 'none'`) и `referrerpolicy="no-referrer"`.
- Запрещены произвольные переходы (`will-navigate`) и новые окна (`setWindowOpenHandler`); при загрузке передаётся только числовой индекс `choiceIndex`, а `yt-dlp` запускается с `--no-exec` и терминатором `--`.
- Скачиваемый `yt-dlp` проходит обязательную проверку SHA-256 по `SHA2-256SUMS` до выдачи прав на запуск.

Подробнее об уязвимостях и отчётах см. [SECURITY.md](SECURITY.md).

---

## 📁 Структура проекта

```text
.github/                   # Шаблоны Issues/PR и GitHub Actions CI
assets/                    # Иконки, логотипы и баннеры (assets/banners/)
docs/                      # Подробная документация (INSTALLATION, USAGE, ARCHITECTURE)
scripts/                   # Хуки и сборка macOS 15+ arm64 (before-pack.cjs, after-pack.cjs, pack-mac.mjs)
src/
├── desktop/               # Десктопное приложение Electron
│   ├── main.ts            # Главный процесс, окно, IPC, single-instance и таймеры автообновления
│   ├── preload.ts         # Безопасный мост contextBridge (window.hydra)
│   ├── types.ts           # Типы IPC-контрактов
│   └── renderer/          # Интерфейс окна (index.html, styles.css, app.js без innerHTML)
├── lib/                   # Общее ядро (Desktop и CLI)
│   ├── ytdlp.ts           # yt-dlp/ffmpeg, SHA-256 верификация, probe, download и автоочистка temp
│   ├── updater.ts         # Фоновая проверка релизов yt-dlp и парсинг SHA2-256SUMS
│   ├── updater.test.ts    # Тесты версий, тегов релизов и SHA2-256SUMS
│   ├── settings.ts        # Атомарные приватные настройки (~/.config/hydra/settings.json)
│   ├── settings.test.ts   # Тесты настроек и прав доступа
│   ├── history.ts         # Атомарная история ссылок (~/.config/hydra/history.json)
│   ├── platforms.ts       # Валидация URL и определение площадки
│   ├── platforms.test.ts  # Тесты URL-валидатора и платформ
│   ├── format.ts          # Форматирование размеров, скорости, времени и путей
│   ├── args.ts            # Парсер аргументов CLI
│   ├── args.test.ts       # Тесты парсера аргументов и тем
│   ├── clipboard.ts       # Чтение буфера обмена для CLI
│   ├── click-map.ts       # Hit-testing кликов мыши по кадрам TUI
│   └── use-mouse-click.ts # Хук SGR-мыши для TUI
├── components/            # TUI-компоненты на Ink (логотип HYDRA, панели, ввод, тесты)
├── app.tsx                # TUI-приложение
├── cli.tsx                # Точка входа CLI
└── theme.ts               # Палитры тем (auto / light / dark)
```

---

## 🛠 Скрипты `npm`

| Команда | Назначение |
| ------- | ---------- |
| `npm run build` | Очищает `dist/` и собирает CLI, `main.js`, `preload.cjs` и `renderer` (`node20`, `treeshake`) |
| `npm run dev` | Пересборка в режиме наблюдения (`tsup --watch`) |
| `npm run start` | Запуск собранного Electron-приложения (`electron .`) |
| `npm run desktop` | Сборка и запуск Electron-приложения |
| `npm run pack:mac` | Сборка нативного `release/HYDRA-1.1.0-arm64.dmg` (macOS 15+, M1–M5, `ULFO`) и `SHA256SUMS.txt` с очисткой временных файлов |
| `npm run pack:dir` | Сборка только распакованного `release/mac-arm64/HYDRA.app` |
| `npm run cli` | Запуск собранного CLI (`node dist/cli.js`) |
| `npm test` | Запуск модульных тестов (`tsx --test src/**/*.test.ts`) |
| `npm run typecheck` | Проверка типов TypeScript (`tsc --noEmit`) |
| `npm run clean` / `clean:release` / `clean:all` | Удаление `dist/`, `release/` или обоих каталогов |

---

## 📚 Документация

- [docs/INSTALLATION.md](docs/INSTALLATION.md) — установка `.dmg` на macOS 15+ (Apple Silicon M1–M5), обход Gatekeeper, сборка из исходников, глобальный CLI и удаление.
- [docs/USAGE.md](docs/USAGE.md) — подробное руководство по Desktop и CLI/TUI, горячие клавиши и устранение неполадок.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — архитектура, контракты IPC, безопасность Electron, SHA-256 проверка и конвейер сборки `arm64`.
- [CHANGELOG.md](CHANGELOG.md) — история изменений релизов.
- [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md)

---

## Примечание о добросовестном использовании

HYDRA предназначена для личного архивирования контента. Скачивание материалов может нарушать условия использования конкретных площадок — сохраняйте только то, на что имеете право, и уважайте труд авторов.

## Лицензия

[MIT](LICENSE)
