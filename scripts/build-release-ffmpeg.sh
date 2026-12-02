#!/bin/bash
set -euo pipefail
[[ $# == 1 ]] || { echo "Usage: $0 DIRECTORY_WITH_SOURCE_ARCHIVES" >&2; exit 64; }
root="$(cd "$1" && pwd -P)"
cd "$root"
shasum -a 256 -c <<'SUMS'
5d16962332603c427b3d0887fc12b9166d6ee2cb1108b1865dd2d5eb06a09505  ffmpeg-8.0.2.tar.xz
ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e  lame-3.100.tar.gz
SUMS
build() (
  arch=$1; ffarch=$2; host=$3; min=$4; jobs=$5
  work=$(mktemp -d "$root/work-$arch.XXXXXX")
  prefix="$work/lib"
  sdk=$(xcrun --sdk macosx --show-sdk-path)
  export MACOSX_DEPLOYMENT_TARGET="$min" SDKROOT="$sdk"
  flags="-arch $arch -isysroot $sdk -mmacosx-version-min=$min"
  cd "$work"
  tar -xzf "$root/lame-3.100.tar.gz"
  tar -xf "$root/ffmpeg-8.0.2.tar.xz"
  cd lame-3.100
  env CC="$(xcrun --find clang)" CFLAGS="$flags -O2 -Wno-implicit-function-declaration" LDFLAGS="$flags" ./configure \
    --build=aarch64-apple-darwin --host="$host" --prefix="$prefix" \
    --disable-shared --enable-static --disable-frontend --disable-decoder --disable-gtktest --disable-nasm
  make -j"$jobs"
  make install
  cd ../ffmpeg-8.0.2
  ./configure --cc="$(xcrun --find clang)" --target-os=darwin --arch="$ffarch" --enable-cross-compile \
    --extra-cflags="$flags -I$prefix/include" --extra-ldflags="$flags -L$prefix/lib" \
    --disable-autodetect --disable-doc --disable-debug --disable-ffplay --disable-x86asm \
    --enable-libmp3lame --enable-videotoolbox
  make -j"$jobs" ffmpeg
  lipo -archs ffmpeg | grep -qx "$arch"
  install -m 0755 ffmpeg "$root/ffmpeg-$arch"
)
if [[ "${HYDRA_FFMPEG_BUILD_ARCH:-}" == arm64 ]]; then
  build arm64 aarch64 aarch64-apple-darwin 15.0 "${HYDRA_FFMPEG_BUILD_JOBS:-4}"
  exit
fi
build arm64 aarch64 aarch64-apple-darwin 15.0 "${HYDRA_FFMPEG_BUILD_JOBS:-4}" >"$root/arm64.log" 2>&1 &
arm=$!
build x86_64 x86_64 x86_64-apple-darwin 13.0 "${HYDRA_FFMPEG_BUILD_JOBS:-4}" >"$root/x86_64.log" 2>&1 &
intel=$!
code=0
wait "$arm" || { tail -35 "$root/arm64.log" >&2; code=1; }
wait "$intel" || { tail -35 "$root/x86_64.log" >&2; code=1; }
exit "$code"
