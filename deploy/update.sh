#!/usr/bin/env bash
# Pull main, install, build and restart. Safe to re-run. Usage: sudo bash deploy/update.sh
set -euo pipefail
# Everything runs inside main(): bash parses the whole function before it starts,
# so the git pull below can replace this file without breaking the running copy.
main() {
  cd /opt/finpulse/app
  # npm on the VM may rewrite package-lock.json (npm prune does); it is never edited
  # here by hand, so drop such changes before pulling.
  sudo -u finpulse git checkout -- package-lock.json
  sudo -u finpulse git pull --ff-only
  # The build needs dev dependencies (vite); on 1 GB RAM give Node a bounded heap.
  sudo -u finpulse npm ci --no-audit --no-fund
  sudo -u finpulse env NODE_OPTIONS=--max-old-space-size=512 npm run build
  sudo -u finpulse npm prune --omit=dev --no-audit --no-fund
  sudo -u finpulse git checkout -- package-lock.json
  sudo systemctl restart finpulse
  # Startup takes a few seconds (Sentry, SoDEX symbols); wait up to 30 s for it.
  for _ in $(seq 1 15); do
    if curl -fsS http://127.0.0.1:3001/api/status 2>/dev/null; then echo; echo ">> FinPulse is up"; exit 0; fi
    sleep 2
  done
  echo ">> FinPulse did not answer in 30 s: sudo journalctl -u finpulse -n 50" >&2
  exit 1
}
main "$@"
