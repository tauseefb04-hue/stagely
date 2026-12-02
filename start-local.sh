#!/usr/bin/env bash
# Run Stagely on this computer with one command. No Docker and no admin password needed.
#
#   bash start-local.sh            build + start, then open http://localhost:3000
#   bash start-local.sh --dev      hot-reload mode, for editing code
#   bash start-local.sh --reset    wipe the local database and uploaded photos first
#   bash start-local.sh --no-open  don't open the browser
#
# Stop it with Ctrl+C. Everything it downloads lives in .tools/ and .local/ in this folder.
#
# Written for the bash 3.2 that ships with macOS, so no bash 4 features.
set -euo pipefail

cd "$(dirname "$0")"
ROOT="$(pwd)"

MIN_MAJOR=20
MIN_MINOR=12
NODE_DIST="${STAGELY_NODE_DIST:-https://nodejs.org/dist/latest-v22.x}"
TOOLS="$ROOT/.tools"

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }

# A Node we downloaded earlier takes priority over whatever is on PATH.
if [ -x "$TOOLS/node/bin/node" ]; then
  PATH="$TOOLS/node/bin:$PATH"
  export PATH
fi

node_ok() {
  command -v node >/dev/null 2>&1 || return 1
  local v major rest minor
  v="$(node -p 'process.versions.node' 2>/dev/null)" || return 1
  major="${v%%.*}"
  rest="${v#*.}"
  minor="${rest%%.*}"
  [ "$major" -gt "$MIN_MAJOR" ] || { [ "$major" -eq "$MIN_MAJOR" ] && [ "$minor" -ge "$MIN_MINOR" ]; }
}

sha256_of() {
  local out=""
  if command -v sha256sum >/dev/null 2>&1; then
    out="$(sha256sum "$1" 2>/dev/null | awk '{print $1}')" || true
  fi
  if [ -z "$out" ] && command -v shasum >/dev/null 2>&1; then
    out="$(shasum -a 256 "$1" 2>/dev/null | awk '{print $1}')" || true
  fi
  if [ -z "$out" ] && command -v openssl >/dev/null 2>&1; then
    out="$(openssl dgst -sha256 -r "$1" 2>/dev/null | awk '{print $1}')" || true
  fi
  printf '%s' "$out"
}

install_node() {
  local os arch sums file tmp expected actual
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) die "Unsupported OS $(uname -s). Install Node 22 from https://nodejs.org and run this again." ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) arch=arm64 ;;
    x86_64 | amd64) arch=x64 ;;
    *) die "Unsupported CPU $(uname -m). Install Node 22 from https://nodejs.org and run this again." ;;
  esac

  say "Node.js ${MIN_MAJOR}.${MIN_MINOR}+ not found. Downloading a private copy of Node 22 (about 50 MB, one time only)..."
  tmp="$(mktemp -d)"
  sums="$(curl -fsSL "$NODE_DIST/SHASUMS256.txt")" || die "Couldn't reach nodejs.org. Check your internet connection."
  file="$(printf '%s\n' "$sums" | awk '{print $2}' | grep -E "^node-v[0-9.]+-${os}-${arch}\.tar\.gz$" | head -n 1)"
  [ -n "$file" ] || die "Couldn't find a Node download for ${os}-${arch}."
  expected="$(printf '%s\n' "$sums" | awk -v f="$file" '$2 == f {print $1}')"

  curl -fL --progress-bar "$NODE_DIST/$file" -o "$tmp/$file" || die "Node download failed."
  actual="$(sha256_of "$tmp/$file")"
  if [ "$actual" != "$expected" ]; then
    rm -rf "$tmp"
    die "Node download is corrupted (checksum mismatch). Please run this again."
  fi

  tar -xzf "$tmp/$file" -C "$tmp"
  rm -rf "$TOOLS/node"
  mkdir -p "$TOOLS"
  mv "$tmp/${file%.tar.gz}" "$TOOLS/node"
  rm -rf "$tmp"
  PATH="$TOOLS/node/bin:$PATH"
  export PATH
  say "Installed $(node -v) into .tools/node"
}

node_ok || install_node
node_ok || die "Node setup failed."

exec node "$ROOT/scripts/local-dev.mjs" ${1+"$@"}
