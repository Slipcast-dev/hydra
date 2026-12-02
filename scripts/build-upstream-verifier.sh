#!/bin/bash
set -euo pipefail
[[ $# == 2 ]] || exit 64
case "$1" in amd64|arm64) arch=$1;; *) exit 64;; esac
out="$(cd "$2" && pwd)"
cd "$(dirname "$0")/verify-upstream"
bin="$out/hydra-verify-upstream"
GOOS=darwin GOARCH="$arch" CGO_ENABLED=0 go build -mod=readonly -trimpath -ldflags='-s -w' -o "$bin" .
case "$arch" in amd64) /usr/bin/lipo -verify_arch x86_64 "$bin";; arm64) /usr/bin/lipo -verify_arch arm64 "$bin";; esac
identity="${HYDRA_SIGN_IDENTITY:--}"
if [[ "$identity" == "-" ]]; then
  /usr/bin/codesign --force --sign - "$bin"
else
  /usr/bin/codesign --force --options runtime --timestamp --sign "$identity" "$bin"
fi

notices="$out/VERIFIER-NOTICES.txt"
{
  printf 'Go toolchain and standard library\n\n'
  goroot="$(go env GOROOT)"
  if [[ -r "$goroot/LICENSE" ]]; then
    cat "$goroot/LICENSE"
  else
    # Homebrew installs LICENSE alongside libexec, not inside it.
    cat "$goroot/../LICENSE"
  fi
  if [[ -r "$goroot/PATENTS" ]]; then cat "$goroot/PATENTS"; fi
  go list -mod=readonly -m -f '{{if not .Main}}{{.Path}} {{.Dir}}{{end}}' all |
  while read -r name dir; do
    [[ -n "$name" ]] || continue
    go mod download "$name"
    if [[ -z "$dir" ]]; then dir="$(go list -mod=readonly -m -f '{{.Dir}}' "$name")"; fi
    [[ -n "$dir" ]]
    printf '\n\n%s\n\n' "$name"
    cat "$dir/LICENSE"
  done
} > "$notices"
