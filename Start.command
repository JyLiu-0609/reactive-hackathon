#!/bin/zsh
set -e
cd "${0:A:h}"
guardian_node="$(command -v node || true)"
if [[ -z "$guardian_node" && -x /Applications/ChatGPT.app/Contents/Resources/node ]]; then
  guardian_node=/Applications/ChatGPT.app/Contents/Resources/node
fi
if [[ -z "$guardian_node" ]]; then
  print 'Node.js 22.12+ is required to start the local server.'
  read '?Press Enter to close.'
  exit 1
fi
if [[ ! -f dist/index.html ]]; then
  print 'Build the project first using the README instructions.'
  read '?Press Enter to close.'
  exit 1
fi
if /usr/bin/curl --silent --fail http://127.0.0.1:4173/ >/dev/null; then
  open http://127.0.0.1:4173/
  exit 0
fi
open http://127.0.0.1:4173/
exec "$guardian_node" scripts/serve.mjs
