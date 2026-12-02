#!/bin/bash
# Bundled in the desktop apps. No package manager or developer tools required.
set -euo pipefail
umask 077
[[ $# == 3 ]] || exit 64
tool=$1
arch=$2
cache=$3
case "$tool" in yt-dlp|ffmpeg) ;; *) exit 64;; esac
case "$arch" in x64) platform=amd64; slice=x86_64;; arm64) platform=arm64; slice=arm64;; *) exit 64;; esac
[[ "$cache" == /* && ! -L "$cache" ]] || exit 64
/bin/mkdir -p "$cache"
[[ -d "$cache" && ! -L "$cache" ]] || exit 64
current="$cache/$tool"
stage=$(/usr/bin/mktemp -d "$cache/.${tool}.XXXXXX")
cleanup() {
  rc=$?
  trap - EXIT
  /bin/rm -rf -- "$stage"
  if (( rc != 0 )); then printf 'failed\n'; fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
curl_https() { /usr/bin/curl -q --silent --show-error --fail --proto '=https' --connect-timeout 8 --max-time 20 "$@"; }
newer() {
  /usr/bin/awk -v new="$1" -v old="$2" 'BEGIN {
    n=split(new,a,"."); m=split(old,b,".");
    for(i=1;i<=n||i<=m;i++){d=(a[i]+0)-(b[i]+0); if(d)exit(d>0?0:1);} exit 1;
  }'
}
version() {
  if [[ "$tool" == yt-dlp ]]; then "$1" --version
  else "$1" -version | /usr/bin/sed -nE '1s/^ffmpeg version ([0-9]+\.[0-9]+(\.[0-9]+)?(\.[0-9]+)?)([^0-9.]|$).*/\1/p'; fi
}
valid_version() { [[ "$1" =~ ^[0-9]{1,4}(\.[0-9]{1,4}){1,3}$ ]]; }
allowed_github_url() {
  [[ "$1" =~ ^https://github\.com/yt-dlp/yt-dlp/releases/download/[0-9.]+/[A-Za-z0-9._-]+$ ||
     "$1" =~ ^https://(release-assets\.githubusercontent\.com|objects\.githubusercontent\.com)/[^[:space:]\#]+$ ]]
}
github_asset() {
  local url=$1 out=$2 limit=$3 reply code target i timeout=20
  if (( limit > 65536 )); then timeout=240; fi
  for i in 1 2 3 4 5; do
    allowed_github_url "$url" || return 1
    reply=$(curl_https --max-time "$timeout" --max-filesize "$limit" --output "$out" --write-out $'%{http_code}\n%{redirect_url}' "$url") || return 1
    code=${reply%%$'\n'*}
    case "$code" in
      200) [[ $(/usr/bin/stat -f %z "$out") -le "$limit" ]] || return 1; return 0 ;;
      301|302|303|307|308) target=${reply#*$'\n'}; [[ "$target" != "$reply" ]] || return 1; url=$target;;
      *) return 1;;
    esac
  done
  return 1
}
old=
if [[ -f "$current" && ! -L "$current" && -x "$current" ]]; then
  old=$(version "$current" 2>/dev/null || true)
  if ! valid_version "$old"; then old=; fi
fi
printf 'checking\n'
if [[ "$tool" == yt-dlp ]]; then
  base=https://github.com/yt-dlp/yt-dlp/releases
  target=$(curl_https --head --output /dev/null --write-out '%{redirect_url}' "$base/latest")
  [[ "$target" =~ ^https://github\.com/yt-dlp/yt-dlp/releases/tag/([0-9]{4}\.[0-9]{1,2}\.[0-9]{1,2}(\.[0-9]{1,4})?)$ ]] || exit 1
  next=${BASH_REMATCH[1]}
  if [[ -n "$old" ]] && ! newer "$next" "$old"; then printf 'unchanged\n'; exit 0; fi
  if [[ -n "$old" ]]; then printf 'updating\n'; else printf 'downloading\n'; fi
  github_asset "$base/download/$next/SHA2-256SUMS" "$stage/sums" 65536
  github_asset "$base/download/$next/SHA2-256SUMS.sig" "$stage/sums.sig" 65536
  verifier="$(cd -- "$(dirname -- "$0")" && pwd)/hydra-verify-upstream"
  [[ -x "$verifier" ]] || exit 1
  "$verifier" "$stage/sums" "$stage/sums.sig"
  expected=$(/usr/bin/awk '$2=="yt-dlp_macos" || $2=="*yt-dlp_macos" {count++; hash=$1} END { if(count!=1)exit 1; print hash }' "$stage/sums")
  [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || exit 1
  github_asset "$base/download/$next/yt-dlp_macos" "$stage/binary" 104857600
  actual=$(/usr/bin/shasum -a 256 "$stage/binary"); [[ "${actual%% *}" == "$expected" ]] || exit 1
else
  base=https://ffmpeg.martin-riedl.de
  target=$(curl_https --max-filesize 65536 --output /dev/null --write-out '%{redirect_url}' "$base/redirect/latest/macos/$platform/release/ffmpeg.zip")
  [[ "$target" == "$base/download/macos/$platform/"* ]] || exit 1
  leaf=${target#"$base/download/macos/$platform/"}
  [[ "$leaf" =~ ^[0-9]+_([0-9]{1,4}(\.[0-9]{1,4}){1,3})/ffmpeg\.zip$ ]] || exit 1
  next=${BASH_REMATCH[1]}
  if [[ -n "$old" ]] && ! newer "$next" "$old"; then printf 'unchanged\n'; exit 0; fi
  if [[ -n "$old" ]]; then printf 'updating\n'; else printf 'downloading\n'; fi
  curl_https --max-time 240 --max-filesize 134217728 --output "$stage/ffmpeg.zip" "$target"
  [[ $(/usr/bin/stat -f %z "$stage/ffmpeg.zip") -le 134217728 ]] || exit 1
  [[ $(/usr/bin/unzip -Z1 "$stage/ffmpeg.zip") == ffmpeg ]] || exit 1
  (ulimit -f 262144; /usr/bin/unzip -p "$stage/ffmpeg.zip" ffmpeg > "$stage/binary")
  /usr/bin/codesign --verify --strict --all-architectures -R='anchor apple generic and certificate leaf[subject.OU] = "KU3N25YGLU" and identifier "ffmpeg"' "$stage/binary"
fi
description=$(/usr/bin/file -b "$stage/binary")
[[ "$description" == *Mach-O* && "$description" == *"$slice"* ]] || exit 1
/bin/chmod 700 "$stage/binary"
installed=$(version "$stage/binary")
[[ "$installed" == "$next" ]] || exit 1
[[ ! -L "$current" && ! -d "$current" ]] || exit 1
/bin/mv -f -- "$stage/binary" "$current"
printf 'ready\n'
