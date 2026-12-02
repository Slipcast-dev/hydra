# HYDRA

[Русский](README.md) · **English**

![HYDRA](assets/banners/repo-banner.svg)

[![Release](https://img.shields.io/github/v/release/Slipcast-dev/hydra?style=for-the-badge)](https://github.com/Slipcast-dev/hydra/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Slipcast-dev/hydra/total?style=for-the-badge)](https://github.com/Slipcast-dev/hydra/releases)
[![Stars](https://img.shields.io/github/stars/Slipcast-dev/hydra?style=for-the-badge)](https://github.com/Slipcast-dev/hydra/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/Slipcast-dev/hydra/ci.yml?branch=main&style=for-the-badge)](https://github.com/Slipcast-dev/hydra/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0ea5e9?style=for-the-badge)](LICENSE)

HYDRA downloads MP4 video and MP3 audio. Paste a link, choose a format and quality, and save the file locally. A separate terminal client (CLI/TUI) is available for macOS, Windows and Linux.

## HYDRA 1.0.1 for macOS

| Your Mac | Version | Minimum macOS | Installer |
| --- | --- | --- | --- |
| Intel (x64) | 1.0.1 | macOS 13 Ventura | [Download Intel DMG](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.1-desktop/HYDRA-1.0.1-electron-x64.dmg) |
| Apple Silicon (ARM64, M series) | 1.0.1 | macOS 15 Sequoia | [Download Apple Silicon DMG](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.1-desktop/HYDRA-1.0.1-swift-arm64.dmg) |

The local `release/` directory contains both DMGs and `SHA256SUMS.txt`.

[Published releases](https://github.com/Slipcast-dev/hydra/releases/latest) · [SHA-256 checksums](https://github.com/Slipcast-dev/hydra/releases/download/v1.0.1-desktop/SHA256SUMS.txt) · [English guide](docs/GUIDE.en.md)

## Features

- Analyze a URL, choose MP4 quality or extract MP3 audio, monitor progress and cancel a job.
- Choose an output directory, reopen recent links and switch appearance without changing the system theme.
- Native Swift desktop app on Apple Silicon; Electron desktop app on Intel.
- On launch HYDRA checks its GitHub release and the media tools in parallel. It downloads missing or newer yt-dlp and FFmpeg from their publishers, without blocking use of installed tools. The status at the bottom explains what is being checked or downloaded. HYDRA checks the yt-dlp publisher signature over its checksums and the binary’s SHA-256, the FFmpeg publisher signature, and its own signed installer metadata. New app installers are saved for manual installation under **Downloads → HYDRA Updates**.

## Install and build

Open **Apple menu → About This Mac** to check the processor and macOS version. Download only the matching installer, verify the checksum, open the DMG and drag HYDRA to Applications. The desktop installers are not notarized by Apple. Do not disable macOS protections.

Developers can run `npm ci`, `npm test`, `npm run typecheck` and `npm run build` with Node.js 22+. On Apple Silicon with Xcode and Go 1.27.4+, run `swift test --scratch-path .build-swift` for the Swift tests or `npm run pack:mac` to produce both DMGs and their checksums.

For the terminal client, run `npm run cli` after building or use `node dist/cli.js --help`.

## Documentation

- [English installation, desktop, terminal and update guide](docs/GUIDE.en.md)
- [Русский: установка](docs/INSTALLATION.md) · [использование](docs/USAGE.md) · [архитектура](docs/ARCHITECTURE.md) · [обновления](docs/UPDATES.md)
- [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)

Save only material you have permission to download.
