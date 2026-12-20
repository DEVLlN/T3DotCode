#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
case "$(uname -m)" in
  arm64) arch=arm64; sha=1c65aaa7d4f1a86e3448f09c536ea45f6e23e2ef472390eee080e9a8deb9a1fe ;;
  x86_64) arch=x64; sha=beb83702da2b17cef03a9b714ece776ccdc4cc424c21d6403e4f5d12d9a74ce8 ;;
  *) echo "Unsupported Mac architecture"; exit 1 ;;
esac
base="$HOME/.t3dotcode"
name="node-v26.14.0-darwin-$arch"
mkdir -p "$base"
if [[ ! -x "$base/$name/bin/node" ]]; then
  temp=$(mktemp -d "$base/runtime.XXXXXXXX")
  trap 'rm -rf "$temp"' EXIT
  echo "Downloading the local Node runtime…"
  curl -fsSL --retry 2 --proto '=https' --proto-redir '=https' "https://nodejs.org/dist/v26.14.0/$name.tar.gz" -o "$temp/node.tar.gz"
  echo "$sha  $temp/node.tar.gz" | shasum -a 256 -c -
  tar -xzf "$temp/node.tar.gz" -C "$temp"
  mv "$temp/$name" "$base/$name"
  rm -rf "$temp"
  trap - EXIT
fi
export PATH="$base/$name/bin:$PATH"
exec "$base/$name/bin/node" scripts/setup.mjs "$@"
