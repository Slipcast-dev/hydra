# HYDRA

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
  <img src="assets/logo-light.svg" alt="HYDRA" width="240">
</picture>

Компактное десктопное приложение (Electron) и консольный загрузчик (CLI/TUI) для скачивания видео и аудио с YouTube, X/Twitter, Instagram, Threads, TikTok, Vimeo и ещё 1 800+ сайтов.

Вставьте ссылку, выберите нужное разрешение (MP4) или аудиодорожку (MP3) — готово. Без рекламы, всплывающих окон и сторонних сайтов.

## Возможности

- **Десктопное приложение на Electron** — компактное окно (`540×640`) с поддержкой macOS, Windows и Linux.
- **Выбор папки сохранения** — по умолчанию используется `~/Downloads`, но в окне можно выбрать любую папку (настройка сохраняется) или передать `-o <папка>` в CLI.
- **Определение буфера обмена** — автоматически находит скопированную ссылку и предлагает вставить её в один клик (`Tab` в TUI).
- **Превью и выбор формата** — показывает обложку, название, автора, длительность и доступные разрешения с примерным размером файла, а также извлечение аудио в MP3.
- **История загрузок** — хранит до 50 недавних ссылок для быстрого повторного скачивания.
- **Темы оформления** — `Авто` (следует системе/терминалу), `Светлая` и `Тёмная`.
- **Фоновое автообновление библиотек (`yt-dlp`)** — десктопное приложение проверяет свежие релизы `yt-dlp` через 3 секунды после запуска и затем каждые 6 часов, атомарно скачивает и проверяет бинарник, показывает статус в баннере окна и автоматически перезапускает HYDRA (если идёт анализ ссылки или загрузка, перезапуск откладывается до их завершения).
- **Полноценный CLI / TUI** — команда `hydra` для работы прямо из терминала с поддержкой клавиатуры и мыши.

## Требования

- **Node.js 18+**
- Всё остальное (`yt-dlp` и `ffmpeg`) подтягивается автоматически:
  - при первом запуске `HYDRA` сначала проверяет собственный управляемый бинарник `~/.hydra/bin/yt-dlp`, затем системную установку (`PATH`, `/opt/homebrew/bin`, `/usr/local/bin`), а при отсутствии скачивает standalone-бинарник в `~/.hydra/bin` (Python не требуется);
  - `ffmpeg` ищется в системе (`PATH`, `/opt/homebrew/bin`, `/usr/local/bin`), а при отсутствии используется встроенный распакованный бинарник `ffmpeg-static`.

## Установка и запуск

```sh
npm install
npm run build
```

### Десктопное приложение (режим разработки)

```sh
npm run desktop
# или после сборки:
npm start
```

### Сборка `.app` и `.dmg` для macOS

```sh
npm run pack:mac    # собирает release/mac/HYDRA.app и release/HYDRA-1.0.0.dmg
npm run pack:dir    # собирает только распакованное release/mac/HYDRA.app
```

Сборка выполняется без подписи разработчика (`identity: null`), поэтому при переносе на другой Mac при первом запуске может потребоваться открытие через **Правый клик → Открыть**.

### Консольный режим (CLI / TUI)

```sh
npm run cli
# или с передачей ссылки и папки сохранения:
node dist/cli.js https://youtu.be/dQw4w9WgXcQ -o ~/Videos
```

Чтобы команда `hydra` была доступна глобально:

```sh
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

Управление в TUI: `↑`/`↓` выбор формата, `Enter` скачать, `Esc` назад/отмена, `Tab` вставить ссылку из буфера, `^t` переключить тему, `^c` выход. Клики мышью также поддерживаются.

## Хранение данных и настройки

- `~/.hydra/bin/` — локально загруженный бинарник `yt-dlp`.
- `~/.config/hydra/settings.json` — выбранная папка сохранения (`outDir`) и тема (`themeMode`).
- `~/.config/hydra/history.json` — история последних 50 ссылок.
- `~/.config/hydra/updater.json` — время последней проверки/обновления `yt-dlp` и статус наличия `ffmpeg`.

## Безопасность Electron

- В `BrowserWindow` включены `contextIsolation: true`, `nodeIntegration: false` и `sandbox: true`.
- Доступ к нативным возможностям предоставляется только через узкий мост `window.hydra` в `preload.cjs`.
- В `renderer` действует строгий `Content-Security-Policy`, запрещены произвольные переходы (`will-navigate`) и открытие новых окон (`setWindowOpenHandler`).
- В IPC передаётся только индекс выбранного формата (`choiceIndex`), без произвольных аргументов командной строки `yt-dlp`.

## Структура проекта

```text
assets/                    # Логотипы (logo-dark.svg, logo-light.svg) и иконки (icon.svg, icon.png, icon.icns)
src/
├── desktop/               # Десктопное приложение Electron
│   ├── main.ts            # Главный процесс, окно, IPC и сборка метаданных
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

## Скрипты `npm`

- `npm run build` — очищает `dist/` и собирает `dist/cli.js`, `dist/desktop/main.js`, `dist/desktop/preload.cjs` и `dist/desktop/renderer/*`.
- `npm run dev` — пересборка в режиме наблюдения (`tsup --watch`).
- `npm run start` — запуск собранного Electron-приложения (`electron .`).
- `npm run desktop` — сборка и запуск Electron-приложения.
- `npm run pack:dir` — сборка `release/mac/HYDRA.app`.
- `npm run pack:mac` — сборка `release/mac/HYDRA.app` и `release/HYDRA-1.0.0.dmg`.
- `npm run cli` — запуск собранного CLI (`node dist/cli.js`).
- `npm test` — запуск модульных тестов (`tsx --test src/**/*.test.ts`).
- `npm run typecheck` — проверка типов TypeScript (`tsc --noEmit`).
- `npm run clean` / `npm run clean:release` — удаление `dist/` и `release/`.

## Примечание о добросовестном использовании

HYDRA предназначена для личного архивирования контента. Скачивание материалов может нарушать условия использования конкретных площадок — сохраняйте только то, на что имеете право, и уважайте труд авторов.

## Лицензия

[MIT](LICENSE)
