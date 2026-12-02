B=http://127.0.0.1:8091/api
J='Content-Type: application/json'
login(){ curl -s -X POST -H "$J" -d "{\"username\":\"$1\",\"password\":\"$2\"}" $B/login | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('token',''))"; }
ADM=$(login boss 1234); A="Authorization: Bearer $ADM"
for u in sales1:sales sales2:sales design1:design store1:store; do n=${u%%:*}; r=${u##*:}; curl -s -X PUT -H "$A" -H "$J" -d "{\"username\":\"$n\",\"name\":\"$n\",\"role\":\"$r\",\"password\":\"1111\"}" $B/users/u_$n; echo -n " $n"; done; echo
S1=$(login sales1 1111); S2=$(login sales2 1111); D1=$(login design1 1111); ST=$(login store1 1111)
echo "tokens: ${S1:0:4} ${S2:0:4} ${D1:0:4} ${ST:0:4}"
P='{"id":"pQA1","name":"QA","client":"عميل اختبار","owner":"u_sales1","user":"sales1","status":"طلب تسعير","items":[{"id":"i1","W":1000,"H":1000,"qty":1}],"discount":5,"winDisc":7,"payments":[{"amt":100}]}'
echo "== sales1 creates project"; curl -s -X PUT -H "Authorization: Bearer $S1" -H "$J" -d "$P" $B/projects/pQA1; echo
echo "== sales2 tries to overwrite sales1 project"; curl -s -X PUT -H "Authorization: Bearer $S2" -H "$J" -d "$P" $B/projects/pQA1; echo
echo "== sales2 list sees it?"; curl -s -H "Authorization: Bearer $S2" $B/projects | python3 -c "import sys,json;print([p['id'] for p in json.load(sys.stdin)['projects']])"
echo "== design1 sees money fields?"; curl -s -H "Authorization: Bearer $D1" $B/projects | python3 -c "import sys,json;ps=json.load(sys.stdin)['projects'];print([{k:p.get(k) for k in ('id','discount','winDisc','payments')} for p in ps])"
echo "== store/design ERP"; curl -s -H "Authorization: Bearer $D1" $B/erp | head -c 100; echo; curl -s -H "Authorization: Bearer $ST" $B/erp | head -c 60; echo
echo "== design1 tries users list"; curl -s -H "Authorization: Bearer $D1" $B/users | head -c 100; echo
echo "== sales1 tries to make itself admin"; curl -s -X PUT -H "Authorization: Bearer $S1" -H "$J" -d '{"username":"sales1","role":"admin","password":"1111"}' $B/users/u_sales1; echo
echo "== overrides write by sales"; curl -s -X PUT -H "Authorization: Bearer $S1" -H "$J" -d '{"sale":{"x":1}}' $B/overrides | head -c 100; echo
echo "== big body"; head -c 120000000 /dev/zero | tr '\0' 'a' | curl -s -X PUT -H "Authorization: Bearer $S1" -H "$J" --data-binary @- $B/projects/pBig -o /dev/null -w "%{http_code}\n"
echo "== brute force"; for i in 1 2 3 4 5 6; do curl -s -X POST -H "$J" -d '{"username":"sales2","password":"0000"}' $B/login -o /dev/null -w "%{http_code} "; done; echo
echo "== correct pin now blocked?"; curl -s -X POST -H "$J" -d '{"username":"sales2","password":"1111"}' $B/login | head -c 80; echo
echo "== logout invalidates"; curl -s -X POST -H "Authorization: Bearer $D1" $B/logout; curl -s -H "Authorization: Bearer $D1" $B/me | head -c 60; echo
