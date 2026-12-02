# اختبارات امكان

تحتاج Python 3 و Playwright (`pip install playwright && playwright install chromium`).

1. شغّل الواجهة: `cd public && python3 -m http.server 8765`
2. بنافذة ثانية:
   - `python3 tests/screens.py` — يفتح كل الشاشات بالعربي والإنجليزي والداكن والجوال ويطبع أي خطأ
   - `python3 tests/design_tools.py` — يجرب أدوات الرسم الـ 51 كل وحدة لحالها
   - `python3 tests/scenarios.py` — سيناريو كامل: مشروع، مواد، تسعير، عرض سعر، عقد، حفظ، إنجليزي
   - `python3 tests/english_leftovers.py` — يطلع النصوص اللي بقت عربي بالوضع الإنجليزي (في /tmp/qa/arleft.json)
3. السيرفر: `mkdir /tmp/t && cp -r server.js public /tmp/t && cd /tmp/t && PORT=8091 node server.js`
   ثم سوّ حساب المدير `boss` / `1234` من `api/setup`، وشغّل `bash tests/server_security.sh`

ملاحظة: السكربتات تكتب صور ونتائج في `/tmp/qa`، سوّ المجلد قبل (`mkdir -p /tmp/qa`).
