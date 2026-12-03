#!/usr/bin/env bash
# Runs the offline known-answer vector checks and negative mutation suite.
# On macOS, /usr/bin/openssl is LibreSSL; automatically prepend Homebrew OpenSSL 3 when OPENSSL is unset.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${OPENSSL:-}" ] && ! openssl version 2>/dev/null | grep -qE '^OpenSSL [3-9]'; then
  for p in /opt/homebrew/opt/openssl@3/bin /usr/local/opt/openssl@3/bin; do
    if [ -x "$p/openssl" ]; then
      export PATH="$p:$PATH"
      break
    fi
  done
fi

bash vectors/verify-openssl.sh
node vectors/verify-with-kit.js
bash test/vectors-negative.sh
