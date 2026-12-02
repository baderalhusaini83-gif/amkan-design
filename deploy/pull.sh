#!/usr/bin/env bash
# Update Amkan from GitHub. Run as root:  bash /opt/amkan-src/deploy/pull.sh
set -euo pipefail
cd /opt/amkan-src && git pull -q --ff-only
node --check server.js
mkdir -p /var/backups/amkan && tar -czf /var/backups/amkan/data-$(date +%F-%H%M).tgz -C /opt/amkan data
rsync -a --delete --exclude data --exclude deploy --exclude .git ./ /opt/amkan/ && chown -R amkan:amkan /opt/amkan
systemctl restart amkan && sleep 1 && curl -fsS http://127.0.0.1:8080/api/ping >/dev/null && echo "✅ تحدّث: $(git log -1 --format='%h %s')"
