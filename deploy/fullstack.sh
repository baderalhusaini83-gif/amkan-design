#!/usr/bin/env bash
# One test server with BOTH programs, linked with one login:
#   /         copy of the sales system (contract-manager-system, branch amkan-design-integration) — EMPTY database
#   /design/  Amkan design & pricing, signed in through the sales system
# Never talks to the production server. WhatsApp and phone push are switched off here.
# Run as root, with GH_TOKEN set (read-only GitHub token):  bash /opt/amkan-src/deploy/fullstack.sh
set -euo pipefail
: "${GH_TOKEN:?GH_TOKEN is missing}"
SRC=$(cd "$(dirname "$0")/.." && pwd)
SALES=/opt/sales
REPO=github.com/baderalhusaini83-gif/contract-manager-system
BRANCH=amkan-design-integration
IP=$(curl -fsS -4 --max-time 5 ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
step() { echo; echo "==> $*"; }

step "1/7 حزم النظام"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl rsync nginx postgresql python3-venv python3-dev build-essential libpq-dev libjpeg-dev zlib1g-dev libffi-dev >/dev/null
if ! node -v 2>/dev/null | grep -qE '^v(2[0-9]|1[89])'; then curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null && apt-get install -y -qq nodejs >/dev/null; fi

# GitHub token for later updates (root only), never in the clone URLs
umask 077; printf 'https://x-access-token:%s@github.com\n' "$GH_TOKEN" > /root/.git-credentials; umask 022
git config --global credential.helper store
git -C "$SRC" remote set-url origin https://github.com/baderalhusaini83-gif/amkan-design

step "2/7 كود نظام المبيعات"
id sales >/dev/null 2>&1 || useradd --system --home "$SALES" --shell /usr/sbin/nologin sales
git config --global --get-all safe.directory | grep -qx /opt/sales || git config --global --add safe.directory /opt/sales
if [ -d "$SALES/.git" ]; then git -C "$SALES" fetch -q origin "$BRANCH" && git -C "$SALES" checkout -q "$BRANCH" && git -C "$SALES" reset -q --hard "origin/$BRANCH"
else git clone -q -b "$BRANCH" "https://$REPO" "$SALES"; fi

step "3/7 مكتبات بايثون (تاخذ كم دقيقة)"
[ -x "$SALES/venv/bin/python" ] || python3 -m venv "$SALES/venv"
"$SALES/venv/bin/pip" install -q --upgrade pip
"$SALES/venv/bin/pip" install -q -r "$SALES/requirements.txt" django-unfold django-storages boto3 djangorestframework \
  djangorestframework-simplejwt python-decouple firebase-admin docxtpl gunicorn

step "4/7 قاعدة البيانات (فاضية)"
read -r DBN DBU DBP < <("$SALES/venv/bin/python" - "$SALES/contract_management/settings.py" <<'PY'
import re, sys
s = open(sys.argv[1], encoding="utf-8").read()
b = s[s.index("DATABASES"):]
g = lambda k: re.search(r"'%s'\s*:\s*'([^']*)'" % k, b).group(1)
print(g("NAME"), g("USER"), g("PASSWORD"))
PY
)
sudo -u postgres psql -qtAc "SELECT 1 FROM pg_roles WHERE rolname='$DBU'" | grep -q 1 \
  || sudo -u postgres psql -q -c "CREATE ROLE \"$DBU\" LOGIN PASSWORD '$DBP'"
sudo -u postgres psql -qtAc "SELECT 1 FROM pg_database WHERE datname='$DBN'" | grep -q 1 \
  || sudo -u postgres createdb -O "$DBU" "$DBN"

step "5/7 إعدادات النسخة التجريبية"
if [ ! -f /etc/amkan.env ]; then umask 077; printf 'AMKAN_KEY=%s\n' "$(openssl rand -hex 32)" > /etc/amkan.env; umask 022; fi
AKEY=$(sed -n 's/^AMKAN_KEY=//p' /etc/amkan.env)
cat > "$SALES/.env" <<ENV
AMKAN_KEY=$AKEY
SITE_BASE_URL=http://$IP
STORAGE_TYPE=local
WHATSAPP_ENABLED=False
FCM_ENABLED=False
ENV
chmod 600 "$SALES/.env"
mkdir -p "$SALES/media" "$SALES/staticfiles"
chown -R sales:sales "$SALES"
cd "$SALES"
sudo -u sales venv/bin/python manage.py migrate --noinput
sudo -u sales venv/bin/python manage.py collectstatic --noinput -v 0

step "6/7 تشغيل البرنامجين"
cat > /etc/systemd/system/sales.service <<U
[Unit]
Description=Sales system (test copy)
After=network.target postgresql.service
[Service]
User=sales
WorkingDirectory=$SALES
ExecStart=$SALES/venv/bin/gunicorn contract_management.wsgi:application -b 127.0.0.1:8000 -w 3 --timeout 120
Restart=always
[Install]
WantedBy=multi-user.target
U
id amkan >/dev/null 2>&1 || useradd --system --home /opt/amkan --shell /usr/sbin/nologin amkan
mkdir -p /opt/amkan
rsync -a --delete --exclude data --exclude deploy --exclude .git "$SRC/" /opt/amkan/
mkdir -p /opt/amkan/data && chown -R amkan:amkan /opt/amkan
cat > /etc/systemd/system/amkan.service <<'U'
[Unit]
Description=Amkan design and pricing (/design/)
After=network.target sales.service
[Service]
User=amkan
WorkingDirectory=/opt/amkan
Environment=PORT=8090
Environment=HOST=127.0.0.1
Environment=DJANGO_SSO=http://127.0.0.1:8000/amkan/
EnvironmentFile=/etc/amkan.env
ExecStart=/usr/bin/node /opt/amkan/server.js
Restart=always
[Install]
WantedBy=multi-user.target
U
cat > /etc/nginx/sites-available/amkan <<N
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    client_max_body_size 100m;
    location /static/ { alias $SALES/staticfiles/; }
    location /media/  { alias $SALES/media/; }
    location = /design { return 301 /design/; }
    location /design/ {
        proxy_pass http://127.0.0.1:8090/;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 120s;
    }
    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
N
rm -f /etc/nginx/sites-enabled/default && ln -sf /etc/nginx/sites-available/amkan /etc/nginx/sites-enabled/amkan
usermod -aG sales www-data
nginx -t -q
systemctl daemon-reload
systemctl enable -q --now sales amkan
systemctl restart sales amkan && systemctl reload nginx
if command -v ufw >/dev/null; then ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; ufw --force enable >/dev/null; fi
cat > /etc/cron.daily/amkan-backup <<'B'
#!/bin/sh
mkdir -p /var/backups/amkan && tar -czf /var/backups/amkan/design-$(date +%F).tgz -C /opt/amkan data
sudo -u postgres pg_dumpall | gzip > /var/backups/amkan/sales-$(date +%F).sql.gz
ls -1t /var/backups/amkan/* | tail -n +61 | xargs -r rm --
B
chmod +x /etc/cron.daily/amkan-backup

step "7/7 فحص"
sleep 3
curl -fsS -o /dev/null http://127.0.0.1:8000/accounts/login/ && echo "✓ نظام المبيعات شغال"
curl -fsS http://127.0.0.1:8090/api/ping | grep -q '"sso":1' && echo "✓ برنامج التصميم شغال ومربوط"
echo
echo "باقي خطوة وحدة: سوّ حساب المدير (اكتب اسم وباسوورد بنفسك):"
echo "   cd $SALES && sudo -u sales venv/bin/python manage.py createsuperuser"
echo "بعدها افتح:  http://$IP/   ثم  http://$IP/design/"
