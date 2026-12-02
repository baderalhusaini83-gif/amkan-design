#!/usr/bin/env bash
# Update both programs on the test server from GitHub. Run as root:  bash /opt/amkan-src/deploy/update-all.sh
set -euo pipefail
mkdir -p /var/backups/amkan
tar -czf /var/backups/amkan/design-$(date +%F-%H%M).tgz -C /opt/amkan data
sudo -u postgres pg_dumpall | gzip > /var/backups/amkan/sales-$(date +%F-%H%M).sql.gz
git -C /opt/amkan-src pull -q --ff-only
node --check /opt/amkan-src/server.js
rsync -a --delete --exclude data --exclude deploy --exclude .git /opt/amkan-src/ /opt/amkan/ && chown -R amkan:amkan /opt/amkan
git config --global --get-all safe.directory | grep -qx /opt/sales || git config --global --add safe.directory /opt/sales
git -C /opt/sales pull -q --ff-only
cd /opt/sales && chown -R sales:sales /opt/sales
sudo -u sales venv/bin/python manage.py migrate --noinput && sudo -u sales venv/bin/python manage.py collectstatic --noinput -v 0
systemctl restart sales amkan && sleep 3
curl -fsS -o /dev/null http://127.0.0.1:8000/accounts/login/ && curl -fsS http://127.0.0.1:8090/api/ping >/dev/null && echo "✅ تحدّث: تصميم $(git -C /opt/amkan-src log -1 --format=%h) · مبيعات $(git -C /opt/sales log -1 --format=%h)"
