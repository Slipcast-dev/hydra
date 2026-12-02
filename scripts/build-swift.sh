#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mode="${1:---run}"
case "$mode" in --run|--build|--verify|--dmg) ;; *) echo "Usage: $0 [--run|--build|--verify|--dmg]" >&2; exit 64;; esac
if [[ "$mode" == --verify ]]; then swift test --scratch-path .build-swift; fi
swift build --configuration release --arch arm64 --scratch-path .build-swift-release
bin="$(swift build --show-bin-path --configuration release --arch arm64 --scratch-path .build-swift-release)"
artifacts="$PWD/.swift-artifacts"
if [[ -n "${HYDRA_SWIFT_ARTIFACTS:-}" ]]; then artifacts="$HYDRA_SWIFT_ARTIFACTS"; fi
mkdir -p "$artifacts"
stage="$(mktemp -d "$artifacts/.stage.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
app="$stage/HYDRA Swift.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
install -m 0755 "$bin/HydraSwift" "$app/Contents/MacOS/HydraSwift"
cp macos/Resources/Info.plist "$app/Contents/Info.plist"
if [[ -n "${HYDRA_TOOL_UPDATE_URL:-}${HYDRA_TOOL_UPDATE_PUBLIC_KEY:-}" ]]; then
  [[ "${HYDRA_TOOL_UPDATE_URL:-}" == https://* && -n "${HYDRA_TOOL_UPDATE_PUBLIC_KEY:-}" ]] ||
    { echo 'A signed update feed requires HTTPS and its Ed25519 public key.' >&2; exit 65; }
  /usr/bin/plutil -insert HydraToolUpdateURL -string "$HYDRA_TOOL_UPDATE_URL" "$app/Contents/Info.plist"
  /usr/bin/plutil -insert HydraToolUpdatePublicKey -string "$HYDRA_TOOL_UPDATE_PUBLIC_KEY" "$app/Contents/Info.plist"
fi
if [[ -r assets/icon.icns ]]; then cp assets/icon.icns "$app/Contents/Resources/HYDRA.icns"; fi
: "${HYDRA_YTDLP_BINARY:=}" "${HYDRA_FFMPEG_BINARY:=}" "${HYDRA_FFPROBE_BINARY:=}" "${HYDRA_TOOL_NOTICES:=}"
if [[ -n "$HYDRA_YTDLP_BINARY$HYDRA_FFMPEG_BINARY$HYDRA_FFPROBE_BINARY" ]]; then
  [[ -n "$HYDRA_YTDLP_BINARY" && -n "$HYDRA_FFMPEG_BINARY" && -n "$HYDRA_TOOL_NOTICES" ]] || \
    { echo 'Provide both verified binaries and their redistribution notices.' >&2; exit 65; }
  mkdir -p "$app/Contents/Resources/Tools"
  /usr/bin/lipo -verify_arch arm64 "$HYDRA_YTDLP_BINARY"
  /usr/bin/lipo -verify_arch arm64 "$HYDRA_FFMPEG_BINARY"
  install -m 0755 "$HYDRA_YTDLP_BINARY" "$app/Contents/Resources/Tools/yt-dlp"
  install -m 0755 "$HYDRA_FFMPEG_BINARY" "$app/Contents/Resources/Tools/ffmpeg"
  if [[ -n "$HYDRA_FFPROBE_BINARY" ]]; then
    /usr/bin/lipo -verify_arch arm64 "$HYDRA_FFPROBE_BINARY"
    install -m 0755 "$HYDRA_FFPROBE_BINARY" "$app/Contents/Resources/Tools/ffprobe"
  fi
  cp "$HYDRA_TOOL_NOTICES" "$app/Contents/Resources/TOOL-NOTICES.txt"
fi
identity="${HYDRA_SIGN_IDENTITY:--}"
# Keep the upstream signatures of bundled executables; re-signing PyInstaller can break its embedded Python runtime.
if [[ -d "$app/Contents/Resources/Tools" ]]; then
  "$app/Contents/Resources/Tools/yt-dlp" --version
  "$app/Contents/Resources/Tools/ffmpeg" -version > /dev/null
fi
codesign --force --options runtime --sign "$identity" "$app"
codesign --verify --strict --deep "$app"
if [[ "$mode" == --dmg ]]; then
  hdiutil create -volname 'HYDRA Swift' -srcfolder "$app" -format UDZO -ov "$artifacts/HYDRA-Swift-arm64.dmg"
fi
final="$artifacts/HYDRA Swift.app"
# Only replace the build script's own artifact, never an installed app.
if [[ -e "$final" ]]; then rm -rf "$final"; fi
mv "$app" "$final"
printf '%s\n' "$final"
if [[ "$mode" == --run ]]; then open "$final"; fi
