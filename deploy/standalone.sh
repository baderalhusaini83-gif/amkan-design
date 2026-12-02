#!/usr/bin/env bash
# Install Amkan on its OWN fresh Ubuntu server (no sales system on it). Run as root:
#   bash /opt/amkan-src/deploy/standalone.sh
# Safe to run again: it never touches /opt/amkan/data.
set -euo pipefail
SRC=$(cd "$(dirname "$0")/.." && pwd)
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl rsync git >/dev/null
if ! node -v 2>/dev/null | grep -qE '^v(2[0-9]|1[89])'; then curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null && apt-get install -y -qq nodejs >/dev/null; fi
command -v nginx >/dev/null || apt-get install -y -qq nginx >/dev/null
id amkan >/dev/null 2>&1 || useradd --system --home /opt/amkan --shell /usr/sbin/nologin amkan
mkdir -p /opt/amkan
rsync -a --delete --exclude data --exclude deploy --exclude .git "$SRC/" /opt/amkan/
mkdir -p /opt/amkan/data && chown -R amkan:amkan /opt/amkan
cat > /etc/systemd/system/amkan.service <<'U'
[Unit]
Description=Amkan design and pricing
After=network.target
[Service]
User=amkan
WorkingDirectory=/opt/amkan
Environment=PORT=8080
Environment=HOST=127.0.0.1
ExecStart=/usr/bin/node /opt/amkan/server.js
Restart=always
[Install]
WantedBy=multi-user.target
U
# nginx in front (plain http on the IP; HTTPS later with: certbot --nginx -d <domain>)
cat > /etc/nginx/sites-available/amkan <<'N'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    client_max_body_size 100m;
    gzip on; gzip_types text/css application/javascript text/javascript application/json image/svg+xml;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
N
rm -f /etc/nginx/sites-enabled/default && ln -sf /etc/nginx/sites-available/amkan /etc/nginx/sites-enabled/amkan
nginx -t -q
systemctl daemon-reload && systemctl enable -q --now amkan && systemctl restart amkan && systemctl reload nginx
if command -v ufw >/dev/null; then ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null 2>&1 || { ufw allow 80 >/dev/null; ufw allow 443 >/dev/null; }; ufw --force enable >/dev/null; fi
# nightly copy of the data, last 30 kept
cat > /etc/cron.daily/amkan-backup <<'B'
#!/bin/sh
mkdir -p /var/backups/amkan && tar -czf /var/backups/amkan/data-$(date +%F).tgz -C /opt/amkan data && ls -1t /var/backups/amkan/data-*.tgz | tail -n +31 | xargs -r rm --
B
chmod +x /etc/cron.daily/amkan-backup
sleep 1; curl -fsS http://127.0.0.1:8080/api/ping >/dev/null && echo "✅ امكان شغال: افتح http://$(curl -fsS -4 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')/"
