# HYDRA 1.0.1 guide

[English home](../README.en.md) · [Русский](../README.md)

## Installation

Choose Intel x64 for a Mac with an Intel processor and macOS 13 or later. Choose Apple Silicon ARM64 for an M-series Mac with macOS 15 or later. Check the processor in **Apple menu → About This Mac**. For a local install, use the DMG and checksums in `release/`; the 1.0.1 download links are in the [English README](../README.en.md).

Compare the SHA-256 printed by `shasum -a 256 PATH_TO_DMG` with the matching entry in the release checksums. Open the verified DMG and copy HYDRA to Applications. The images are not notarized by Apple; do not disable system protections.

## Download media

1. Paste the URL into HYDRA and press Enter.
2. Choose the destination folder, then select MP4 or MP3 and the quality.
3. Start the download, watch progress, and open the completed file in Finder. Use Cancel to stop a task.

The download screen shows the percentage when the total size is known and the downloaded bytes with an animated indicator when it is not. The bottom status line is for tool and app updates, not media progress. A canceled download is not published as a finished file. The application keeps local settings and recent links. The Swift app can read legacy Electron settings on first launch and stores its own changes separately.

## Terminal client

Run `npm ci` and `npm run build` with Node.js 22 or later. Start with `npm run cli` or run `node dist/cli.js --help` to see arguments. This standalone TypeScript client is not affected by the new desktop update channel.

## Background updates

At startup HYDRA checks its GitHub release, yt-dlp and FFmpeg in parallel. Existing tools can be used without waiting for those checks. Missing or newer tools download in the background. The status at the bottom shows what HYDRA is doing. After setup it can use the already downloaded tools when the update server is offline. The desktop app verifies the OpenPGP signature over yt-dlp’s checksums against a bundled publisher key, then checks the binary’s SHA-256. A rejected update does not replace a working copy. The app installer still requires signed metadata and a matching SHA-256 checksum. A new DMG is saved under **Downloads → HYDRA Updates**. You install it manually; HYDRA does not replace or restart itself in this distribution. Both yt-dlp and FFmpeg update separately for future jobs.

See the Russian [maintainer release guide](UPDATES.md) for build, signing and publishing steps.
