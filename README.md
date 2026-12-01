<div align="center">

<img src="assets/banners/repo-banner.png" alt="HYDRA — Desktop & CLI Media Downloader" width="100%" />

<br/><br/>

<a href="https://github.com/Slipcast-dev/hydra/releases/latest"><img src="https://img.shields.io/github/v/release/Slipcast-dev/hydra?color=22d3ee&style=for-the-badge&label=Release" alt="Latest Release" /></a>
<a href="https://github.com/Slipcast-dev/hydra/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Slipcast-dev/hydra/ci.yml?branch=main&label=CI&style=for-the-badge" alt="CI Status" /></a>
<a href="LICENSE"><img src="https://img.shields.io/github/license/Slipcast-dev/hydra?color=0ea5e9&style=for-the-badge&label=License" alt="MIT License" /></a>
<img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 18+" />
<img src="https://img.shields.io/badge/Electron-35-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron 35" />

<br/><br/>

**Компактное десктопное приложение (Electron) и консольный загрузчик (CLI/TUI) для скачивания видео и аудио с YouTube, X/Twitter, Instagram, Threads, TikTok, Vimeo и ещё 1 800+ сайтов.**

Вставьте ссылку, выберите разрешение **MP4** или аудиодорожку **MP3** — готово. Без рекламы, всплывающих окон и сторонних веб-сервисов.

<br/>

[Возможности](#-возможности) · [Как пользоваться](#-как-пользоваться) · [Установка](#-установка) · [CLI и TUI](#-консольный-режим-cli--tui) · [Документация](#-документация) · [Скачать релиз](https://github.com/Slipcast-dev/hydra/releases/latest)

</div>

---

## ✨ Возможности

<p align="center">
  <img src="assets/banners/features-banner.svg" alt="Возможности HYDRA" width="100%" />
</p>

- **Десктопное приложение на Electron** — компактное окно (`540×640`) для macOS, Windows и Linux.
- **Поддержка 1 800+ сайтов** — YouTube, YouTube Music, X/Twitter, Instagram, Threads, TikTok, Vimeo, Twitch, Reddit, Facebook и другие площадки на базе `yt-dlp`.
- **Превью и выбор качества** — отображает обложку, название, автора, длительность, доступные разрешения **MP4** с примерным размером файла, а также извлечение аудио в **MP3** через встроенный `ffmpeg-static`.
- **Определение буфера обмена** — автоматически находит скопированную ссылку и предлагает вставить её в один клик (или клавишей `Tab` в TUI).
- **Выбор папки сохранения** — по умолчанию используется `~/Downloads`, но можно выбрать любую папку (сохраняется между запусками) или передать `-o <папка>` в CLI.
- **История загрузок и темы** — хранит до 50 недавних URL; поддерживает темы `Авто` (следует системе), `Светлая` и `Тёмная`.
- **Фоновое автообновление `yt-dlp`** — проверяет свежие релизы через 3 секунды после запуска Electron-приложения и далее каждые 6 часов, атомарно скачивает и верифицирует бинарник, показывает статус в баннере окна и автоматически перезапускает HYDRA (если идёт анализ или загрузка, перезапуск откладывается до их завершения).
- **Полноценный CLI / TUI** — команда `hydra` для терминала с поддержкой клавиатуры и кликов мышью.

---

## 🚀 Как пользоваться

<p align="center">
  <img src="assets/banners/workflow-banner.svg" alt="Как работает HYDRA — 3 простых шага" width="100%" />
</p>

### В десктопном приложении

1. Запустите **HYDRA** — если в буфере обмена уже есть ссылка, она определится автоматически.
2. Вставьте URL видео или аудио и нажмите **Enter** (при необходимости выберите папку сохранения).
3. Выберите нужное разрешение **MP4** или **MP3** — следите за скоростью и прогрессом, а по завершении откройте файл в Finder / папке в один клик.

> Подробное руководство со всеми сценариями и разбором частых вопросов: [docs/USAGE.md](docs/USAGE.md).

---

## 📦 Установка

<p align="center">
  <img src="assets/banners/install-banner.svg" alt="Способы установки HYDRA" width="100%" />
</p>

### Требования

- Для готового установщика macOS (`.dmg`) ничего дополнительно ставить не нужно.
- Для запуска из исходников или использования CLI требуется **Node.js 18+**.
- **`yt-dlp` и `ffmpeg` настраиваются автоматически**:
  - при первом запуске `HYDRA` сначала проверяет управляемый бинарник `~/.hydra/bin/yt-dlp`, затем системный (`PATH`, `/opt/homebrew/bin`, `/usr/local/bin`), а при отсутствии скачивает standalone-бинарник в `~/.hydra/bin` (Python не требуется);
  - `ffmpeg` ищется в системе (`PATH`, `/opt/homebrew/bin`, `/usr/local/bin`), а при отсутствии используется встроенный `ffmpeg-static`.

### Вариант 1: Готовый установщик для macOS (`.dmg`)

1. Перейдите на страницу [GitHub Releases](https://github.com/Slipcast-dev/hydra/releases/latest) и выберите сборку под архитектуру вашего Mac:
   - **Apple Silicon (M1 / M2 / M3 / M4):** `HYDRA-1.0.0-arm64.dmg` *(рекомендуется — нативная `arm64`-сборка без Rosetta 2)*
   - **Intel Mac (`x64`):** `HYDRA-1.0.0.dmg`
2. *(Опционально)* Скачайте `SHA256SUMS.txt` и проверьте контрольную сумму нужного образа:
   ```sh
   shasum -a 256 -c SHA256SUMS.txt --ignore-missing
   ```
3. Откройте `.dmg` и перетащите **HYDRA.app** в **Applications**.

> **Первый запуск на macOS:** сборка не подписана платным сертификатом Apple (`identity: null`), поэтому при первом запуске откройте приложение через **Правый клик → Открыть** (или выполните `xattr -dr com.apple.quarantine /Applications/HYDRA.app`). Подробнее — в [docs/INSTALLATION.md](docs/INSTALLATION.md).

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

Сборка `.app` и `.dmg` для macOS вручную:

```sh
npm run pack:mac:arm64  # собирает нативный Apple Silicon: release/mac-arm64/HYDRA.app и release/HYDRA-1.0.0-arm64.dmg
npm run pack:dir:arm64  # собирает только распакованное release/mac-arm64/HYDRA.app
npm run pack:mac:x64    # собирает Intel x64: release/mac/HYDRA.app и release/HYDRA-1.0.0.dmg
npm run pack:mac        # сборка под текущую архитектуру хоста
npm run pack:dir        # сборка только .app под текущую архитектуру хоста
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

- `~/.hydra/bin/` — локально загруженный управляемый бинарник `yt-dlp`.
- `~/.config/hydra/settings.json` — выбранная папка сохранения (`outDir`) и тема (`themeMode`).
- `~/.config/hydra/history.json` — история последних 50 ссылок.
- `~/.config/hydra/updater.json` — время последней проверки/обновления `yt-dlp` и статус наличия `ffmpeg`.

---

## 🔒 Безопасность Electron

- В `BrowserWindow` включены `contextIsolation: true`, `nodeIntegration: false` и `sandbox: true`.
- Доступ к нативным возможностям предоставляется только через узкий мост `window.hydra` в `preload.cjs`.
- В `renderer` действует строгий `Content-Security-Policy`, запрещены произвольные переходы (`will-navigate`) и открытие новых окон (`setWindowOpenHandler`).
- В IPC передаётся только индекс выбранного формата (`choiceIndex`), без произвольных аргументов командной строки `yt-dlp`.

Подробнее об уязвимостях и отчётах см. [SECURITY.md](SECURITY.md).

---

## 📁 Структура проекта

```text
.github/                   # Шаблоны Issues/PR и GitHub Actions CI
assets/                    # Иконки, логотипы и баннеры (assets/banners/)
docs/                      # Подробная документация (INSTALLATION, USAGE, ARCHITECTURE)
scripts/                   # Хук сборки (before-pack.cjs: подбор ffmpeg-static под arm64/x64)
src/
├── desktop/               # Десктопное приложение Electron
│   ├── main.ts            # Главный процесс, окно, IPC и таймеры автообновления
│   ├── preload.ts         # Безопасный мост contextBridge (window.hydra)
│   ├── types.ts           # Типы IPC-контрактов
│   └── renderer/          # Интерфейс окна (index.html, styles.css, app.js)
├── lib/                   # Общее ядро (Desktop и CLI)
│   ├── ytdlp.ts           # Интеграция с yt-dlp и ffmpeg
│   ├── updater.ts         # Фоновая проверка и обновление yt-dlp из GitHub Releases
│   ├── updater.test.ts    # Тесты сравнения версий и разбора тегов релизов
│   ├── settings.ts        # Настройки (~/.config/hydra/settings.json)
│   ├── settings.test.ts   # Тесты настроек
│   ├── history.ts         # История ссылок (~/.config/hydra/history.json)
│   ├── platforms.ts       # Определение площадки и валидация URL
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
| `npm run build` | Очищает `dist/` и собирает CLI, `main.js`, `preload.cjs` и `renderer` |
| `npm run dev` | Пересборка в режиме наблюдения (`tsup --watch`) |
| `npm run start` | Запуск собранного Electron-приложения (`electron .`) |
| `npm run desktop` | Сборка и запуск Electron-приложения |
| `npm run pack:dir` | Сборка распакованного `HYDRA.app` под архитектуру хоста |
| `npm run pack:dir:arm64` | Сборка распакованного `release/mac-arm64/HYDRA.app` (Apple Silicon) |
| `npm run pack:mac` | Сборка `.app` и `.dmg` под архитектуру хоста |
| `npm run pack:mac:arm64` | Сборка `HYDRA.app` и `HYDRA-1.0.0-arm64.dmg` для Apple Silicon (`arm64`) |
| `npm run pack:mac:x64` | Сборка `HYDRA.app` и `HYDRA-1.0.0.dmg` для Intel Mac (`x64`) |
| `npm run cli` | Запуск собранного CLI (`node dist/cli.js`) |
| `npm test` | Запуск модульных тестов (`tsx --test src/**/*.test.ts`) |
| `npm run typecheck` | Проверка типов TypeScript (`tsc --noEmit`) |
| `npm run clean` / `npm run clean:release` | Удаление `dist/` и `release/` |

---

## 📚 Документация

- [docs/INSTALLATION.md](docs/INSTALLATION.md) — установка `.dmg`, обход Gatekeeper, сборка из исходников, глобальный CLI и удаление.
- [docs/USAGE.md](docs/USAGE.md) — подробное руководство по Desktop и CLI/TUI, горячие клавиши и устранение неполадок.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — архитектура, контракты IPC, безопасность Electron и жизненный цикл `yt-dlp`/`ffmpeg`.
- [CHANGELOG.md](CHANGELOG.md) — история изменений релизов.
- [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md)

---

## Примечание о добросовестном использовании

HYDRA предназначена для личного архивирования контента. Скачивание материалов может нарушать условия использования конкретных площадок — сохраняйте только то, на что имеете право, и уважайте труд авторов.

## Лицензия

[MIT](LICENSE)
