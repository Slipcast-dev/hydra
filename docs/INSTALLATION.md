# Установка HYDRA

## Две сборки macOS

| Сборка | Минимальная система | Образ |
| --- | --- | --- |
| Electron Intel (x64) | macOS 13 Ventura | [Intel DMG](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.0-desktop/HYDRA-1.0.0-electron-x64.dmg) |
| Swift Apple Silicon (ARM64) | macOS 15 Sequoia | [Apple Silicon DMG](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.0-desktop/HYDRA-1.0.0-swift-arm64.dmg) |

Выберите один образ по чипу и версии macOS, откройте его и скопируйте HYDRA в «Программы». Если там уже есть HYDRA, не заменяйте её до проверки новой версии. Образы доступны в [GitHub Releases](https://github.com/Slipcast-dev/hydra/releases/latest) и не нотариализованы Apple. Не отключайте защиту macOS. Сверьте сумму выбранного образа с [SHA-256](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.0-desktop/SHA256SUMS.txt):

```sh
shasum -a 256 /путь/к/установщику.dmg
```

Готовые образы не требуют Node.js или отдельного Python. FFmpeg и yt-dlp не входят в образы. Приложение скачивает их напрямую с сайтов издателей. При первом запуске нужен интернет, но публикация HYDRA для установки инструментов не требуется. Нижняя строка показывает статус. Подписанные обновления настраиваются по [инструкции](UPDATES.md). Swift хранит пользовательские данные отдельно и может прочитать прежние настройки и историю при первом запуске.

## Сборка из исходников

Нужны Node.js 22+, npm, Xcode и Mac с Apple Silicon для полной матрицы. Для загрузки дистрибутивов Electron и проверенных бинарников требуется HTTPS-доступ к GitHub.

```sh
npm ci
npm test
npm run typecheck
swift test --scratch-path .build-swift
npm run pack:mac
```

Последняя команда готовит два DMG и `SHA256SUMS.txt` в `release/`. Предыдущие образы заменяются только после проверки двух новых. Маркировка macOS 13+ проверяется по метаданным и бинарникам Intel; фактический запуск на Mac с Ventura нужно проверять отдельно. Отдельный Electron ARM64 больше не собирается; для Apple Silicon используйте Swift.

## Очистка проекта

`node_modules/`, `dist/`, `.build-swift/` и `.build-swift-release/` можно убрать после тестов или сборки. Перед следующей сборкой выполните `npm ci`; Swift восстановит свои артефакты автоматически. Сохраняйте готовые DMG и `SHA256SUMS.txt` в `release/`, а подписанные манифесты и примечания к выпуску в `update-assets/`. Очистка проекта не затрагивает установленную HYDRA, её инструменты или загруженные файлы.

## Терминальная версия

CLI/TUI по-прежнему находится в TypeScript-пакете и работает на поддерживаемых Node.js системах. Сборка и запуск:

```sh
npm run build
node dist/cli.js
# Необязательно: добавить команду hydra для локальной разработки.
npm link
hydra
```

См. [руководство по использованию](USAGE.md). Для удаления установленного приложения достаточно убрать его из «Программ»; это не удаляет загруженные файлы и настройки. Не удаляйте данные CLI и Electron ради очистки Swift-сборки.
