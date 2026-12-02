#!/usr/bin/env bash
# First-time install of the design app on the sales-system server. Run as root from the unzipped amkan-server folder.
set -euo pipefail
command -v node >/dev/null && node -v | grep -qE '^v(1[89]|[2-9][0-9])' || { curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y nodejs; }
id amkan >/dev/null 2>&1 || useradd --system --home /opt/amkan --shell /usr/sbin/nologin amkan
mkdir -p /opt/amkan
rsync -a --delete --exclude data --exclude deploy ./ /opt/amkan/
mkdir -p /opt/amkan/data && chown -R amkan:amkan /opt/amkan
if [ ! -f /etc/amkan.env ]; then
  KEY=$(openssl rand -hex 32)
  printf 'AMKAN_KEY=%s\n# SSO_ONLY=1\n' "$KEY" > /etc/amkan.env && chmod 600 /etc/amkan.env
  echo ">>> Put this same value in Django settings as AMKAN_KEY (from /etc/amkan.env)."
fi
cp deploy/amkan.service /etc/systemd/system/amkan.service
systemctl daemon-reload && systemctl enable --now amkan
echo ">>> Now add deploy/nginx-design.conf inside the nginx server block, then: nginx -t && systemctl reload nginx"
