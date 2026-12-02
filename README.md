# HYDRA

**Русский** · [English](README.en.md)

![HYDRA](assets/banners/repo-banner.svg)

[![Release](https://img.shields.io/github/v/release/Slipcast-dev/hydra?style=for-the-badge)](https://github.com/Slipcast-dev/hydra/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Slipcast-dev/hydra/total?style=for-the-badge)](https://github.com/Slipcast-dev/hydra/releases)
[![Stars](https://img.shields.io/github/stars/Slipcast-dev/hydra?style=for-the-badge)](https://github.com/Slipcast-dev/hydra/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/Slipcast-dev/hydra/ci.yml?branch=main&style=for-the-badge)](https://github.com/Slipcast-dev/hydra/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0ea5e9?style=for-the-badge)](LICENSE)

HYDRA загружает видео в MP4 и аудио в MP3. Вставьте ссылку, выберите качество и папку сохранения. Отдельный CLI/TUI доступен для macOS, Windows и Linux.

## HYDRA 1.0 для macOS

| Ваш Mac | Версия | Минимальная macOS | Установщик |
| --- | --- | --- | --- |
| Intel (x64) | 1.0 | macOS 13 Ventura | [Скачать Intel DMG](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.0-desktop/HYDRA-1.0.0-electron-x64.dmg) |
| Apple Silicon (ARM64, M‑серия) | 1.0 | macOS 15 Sequoia | [Скачать Apple Silicon DMG](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.0-desktop/HYDRA-1.0.0-swift-arm64.dmg) |

На локальном компьютере оба DMG и `SHA256SUMS.txt` лежат в `release/`. Прямые ссылки на 1.0 заработают после публикации.

[Опубликованные релизы](https://github.com/Slipcast-dev/hydra/releases/latest) · [SHA-256](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.0-desktop/SHA256SUMS.txt) · [Установка](docs/INSTALLATION.md) · [Обновления](docs/UPDATES.md)

## ✨ Возможности

<p align="center">
  <img src="assets/banners/features-banner.svg" alt="Возможности HYDRA" width="100%" />
</p>

- **Две сборки для Mac:** Electron Intel x64 (macOS 13+) и Swift Apple Silicon ARM64 (macOS 15+). Swift использует нативный интерфейс без Electron и Node.js.
- **Поддержка 1 800+ сайтов** — YouTube, YouTube Music, X/Twitter, Instagram, Threads, TikTok, Vimeo, Twitch, Reddit, Facebook и другие площадки на базе `yt-dlp`.
- **Превью и выбор качества** — отображает обложку, название, автора, длительность, доступные разрешения **MP4** с примерным размером файла, а также извлечение аудио в **MP3** через FFmpeg.
- **Определение буфера обмена** — автоматически находит скопированную ссылку и предлагает вставить её в один клик (или клавишей `Tab` в TUI).
- **Выбор папки сохранения** — по умолчанию используется `~/Downloads`, но можно выбрать любую папку (сохраняется между запусками) или передать `-o <папка>` в CLI.
- **История загрузок и темы** — хранит до 50 недавних URL; поддерживает темы `Авто` (следует системе), `Светлая` и `Тёмная`.
- **Фоновые обновления:** HYDRA параллельно проверяет обновления приложения и инструментов. Уже скачанные yt-dlp и FFmpeg можно использовать сразу; новые версии инструментов загружаются напрямую у издателей. Нижняя строка показывает ход работы. HYDRA сохраняет новый проверенный DMG в «Загрузки → HYDRA Updates». Приложение устанавливается вручную.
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

[Установка и выбор сборки](docs/INSTALLATION.md) · [Архитектура](docs/ARCHITECTURE.md) · [Swift-проект](docs/SWIFT.md)

Десктопные сборки не нотариализованы Apple. Проверьте контрольную сумму образа перед установкой. При первом запуске нужен интернет для загрузки инструментов. Готовые приложения не требуют Node.js; для сборки CLI нужен Node.js 22+.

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
- HYDRA проверяет подпись и SHA-256 установщика, опубликованный хеш yt-dlp и подпись издателя FFmpeg. Подробнее: [Обновления](docs/UPDATES.md).

Подробнее об уязвимостях и отчётах см. [SECURITY.md](SECURITY.md).

---

## 📁 Структура проекта

```text
.github/                   # Шаблоны Issues/PR и GitHub Actions CI
assets/                    # Иконки, логотипы и баннеры (assets/banners/)
docs/                      # Подробная документация (INSTALLATION, USAGE, ARCHITECTURE)
Package.swift              # Корневой манифест SwiftPM
macos/                     # Нативное приложение, ядро, ресурсы и тесты
scripts/                   # Упаковка двух версий macOS и контрольные суммы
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
| `npm run build` | Очищает `dist/` и собирает CLI и Electron |
| `npm run dev` | Пересборка в режиме наблюдения (`tsup --watch`) |
| `npm run start` | Запуск собранного Electron-приложения (`electron .`) |
| `npm run desktop` | Сборка и запуск Electron-приложения |
| `npm run pack:mac` | Собрать два DMG и `SHA256SUMS.txt` в `release/` |
| `npm run cli` | Запуск собранного CLI (`node dist/cli.js`) |
| `npm test` | Запуск модульных тестов (`tsx --test src/**/*.test.ts`) |
| `npm run typecheck` | Проверка типов TypeScript (`tsc --noEmit`) |
| `npm run clean` / `clean:release` / `clean:all` | Удаление `dist/`, `release/` или обоих каталогов |

---

## 📚 Документация

- [docs/INSTALLATION.md](docs/INSTALLATION.md) — выбор одного из двух DMG, сборка и CLI.
- [docs/USAGE.md](docs/USAGE.md) — подробное руководство по Desktop и CLI/TUI, горячие клавиши и устранение неполадок.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — архитектура, контракты IPC, безопасность Electron, SHA-256 проверка и сборка Intel и Apple Silicon.
- [CHANGELOG.md](CHANGELOG.md) — история изменений релизов.
- [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md)

---

## Примечание о добросовестном использовании

HYDRA предназначена для личного архивирования контента. Скачивание материалов может нарушать условия использования конкретных площадок — сохраняйте только то, на что имеете право, и уважайте труд авторов.

Фоновые обновления: [настройка и выпуск подписанных пакетов](docs/UPDATES.md).

## Лицензия

[MIT](LICENSE)
