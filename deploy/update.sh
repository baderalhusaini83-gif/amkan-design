#!/usr/bin/env bash
# Update the design app to a new version. Usage (as root):  bash update.sh /path/to/amkan-server.zip
# Keeps all data (/opt/amkan/data) and takes a dated copy of it first.
set -euo pipefail
ZIP=${1:?usage: update.sh amkan-server.zip}
T=$(mktemp -d); unzip -q "$ZIP" -d "$T"
SRC="$T/amkan-server"; [ -f "$SRC/server.js" ] || { echo "not an amkan-server zip"; exit 1; }
node --check "$SRC/server.js"
mkdir -p /var/backups/amkan && tar -czf /var/backups/amkan/data-$(date +%F-%H%M).tgz -C /opt/amkan data
ls -1t /var/backups/amkan/data-*.tgz | tail -n +31 | xargs -r rm --
rsync -a --delete --exclude data --exclude deploy "$SRC/" /opt/amkan/
chown -R amkan:amkan /opt/amkan
systemctl restart amkan && sleep 1 && curl -fsS http://127.0.0.1:8090/api/ping && echo " <- OK"
rm -r "$T"
