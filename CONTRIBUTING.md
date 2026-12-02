# Руководство для контрибьюторов

Спасибо за интерес к развитию **HYDRA**! Мы рады баг-репортам, предложениям новых возможностей и Pull Request'ам.

## Подготовка окружения

Требуется **Node.js 22+**.

```sh
git clone https://github.com/Slipcast-dev/hydra.git
cd hydra
npm ci
npm run build
```

## Проверка перед отправкой PR

Перед созданием Pull Request убедитесь, что все проверки проходят без ошибок:

```sh
npm test          # запуск модульных тестов (tsx --test src/**/*.test.ts)
npm run typecheck # проверка типов TypeScript (tsc --noEmit)
npm run build     # сборка CLI, Electron main/preload и renderer
```

При изменениях в десктопном интерфейсе или TUI проверьте также ручной запуск:

```sh
npm run desktop   # запуск Electron-приложения
npm run cli       # запуск TUI-версии в терминале
```

Для Swift запускайте swift test --scratch-path .build-swift. Полная локальная матрица: npm run pack:mac на Mac с Apple Silicon.

## Стандарты кода

- **TypeScript (`strict: true`)**: не добавляйте `@ts-ignore` или `any` без крайней необходимости.
- **Безопасность Electron**: сохраняйте `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` и строгий CSP; не передавайте произвольные аргументы командной строки `yt-dlp` через IPC.
- **Тесты**: для новой логики в `src/lib/` добавляйте модульные тесты рядом с исходным файлом (`*.test.ts`).
- **Документация**: при изменении команд CLI, настроек, IPC-контрактов или структуры проекта обновляйте [README.md](README.md) и файлы в [docs/](docs/).

## Порядок работы с ветками и PR

1. Создайте форк репозитория и новую ветку от `main` (`feat/...` или `fix/...`).
2. Внесите изменения небольшими логическими коммитами с понятными сообщениями.
3. Откройте Pull Request, заполнив шаблон PR и указав результаты тестов.
