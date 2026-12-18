#!/bin/bash
# 로컬 테스트용 데이터 넣기 (Firebase 에뮬레이터 전용 — 실제 서버와 상관없음)
#  1) 에뮬레이터 켜기:  firebase emulators:start --project demo-chaekoreum --only auth,firestore
#  2) 사이트 켜기:      python3 -m http.server 5181 --bind 127.0.0.1   → http://127.0.0.1:5181/
#  3) 이 파일 실행:     bash tools/local_seed.sh
# 로그인(이메일 로그인) — 아래 두 값. 백오피스(http://127.0.0.1:5181/admin/)는 구글 로그인만 있어서 로컬에선 열기 어렵다.
EMAIL="tester@example.test"
PW="test1234"

A=http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1
B="http://127.0.0.1:8086/v1/projects/demo-chaekoreum/databases/(default)/documents"
ID=$(curl -s -X POST "$A/accounts:signUp?key=demo-key" -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\",\"returnSecureToken\":true}" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("localId",""))')
[ -z "$ID" ] && { echo "계정을 못 만들었어요 (이미 있거나 에뮬레이터가 꺼져 있음)"; exit 1; }
curl -s -o /dev/null -X POST "$A/accounts:update?key=demo-key" -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' -d "{\"localId\":\"$ID\",\"emailVerified\":true}"
put(){ curl -s -o /dev/null -X PATCH "$B/$1" -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' -d "$2"; }
for k in terms consent privacy; do put legal/$k '{"fields":{"version":{"integerValue":"1"},"title":{"stringValue":"테스트"},"body":{"stringValue":"테스트용 문서"}}}'; done
put accounts/$ID "{\"fields\":{\"status\":{\"stringValue\":\"active\"},\"email\":{\"stringValue\":\"$EMAIL\"},\"agreed\":{\"mapValue\":{\"fields\":{\"terms\":{\"integerValue\":\"1\"},\"consent\":{\"integerValue\":\"1\"},\"privacy\":{\"integerValue\":\"1\"}}}}}}"
put accounts/$ID/profiles/p1 '{"fields":{"name":{"stringValue":"테스트"},"avatar":{"integerValue":"1"},"favs":{"arrayValue":{}},"solved":{"mapValue":{}},"wrong":{"mapValue":{}}}}'
put admins/$EMAIL '{"fields":{"name":{"stringValue":"test"}}}'
bk(){ put accounts/$ID/profiles/p1/books/$1 "{\"fields\":{\"t\":{\"stringValue\":\"$2\"},\"kind\":{\"stringValue\":\"$3\"},\"pg\":{\"integerValue\":\"$4\"},\"lv\":{\"stringValue\":\"$5\"},\"how\":{\"stringValue\":\"$8\"},\"d\":{\"stringValue\":\"$6\"},\"star\":{\"integerValue\":\"$7\"},\"a\":{\"stringValue\":\"\"},\"memo\":{\"stringValue\":\"\"},\"bid\":{\"stringValue\":\"\"},\"at\":{\"integerValue\":\"1\"}}}"; }
bk b1 "구름빵" ko 40 1 2026-12-01 5 self
bk b2 "Frog and Toad Together" en 64 2 2026-11-20 4 self
bk b3 "효자동 간장뎅" ko 120 5 2026-10-02 3 self
bk b4 "Magic Tree House 1" en 70 3 2026-04-10 5 self
bk b5 "하하 자매 떡 집" ko 80 2 2026-09-15 4 aloud    # 책자람에 있는 책 → '새로 들어옴' 알림 시험
curl -s -o /dev/null -X POST "$B/accounts/$ID/profiles/p1/plays" -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
  -d '{"fields":{"bookId":{"stringValue":"bmxkaegfjvus98"},"part":{"stringValue":"all"},"label":{"stringValue":""},"score":{"integerValue":"9"},"total":{"integerValue":"10"},"at":{"integerValue":"1797000000000"}}}'
put accounts/OTHER/profiles/p1/books/x1 '{"fields":{"t":{"stringValue":"구름빵"},"kind":{"stringValue":"ko"},"pg":{"integerValue":"40"},"lv":{"stringValue":"1"},"d":{"stringValue":"2026-12-05"},"a":{"stringValue":"백희나"},"p":{"stringValue":"한솔수북"}}}'
echo "로컬 테스트 데이터를 넣었어요. http://127.0.0.1:5181/ 에서 이 파일 위쪽의 EMAIL/PW 로 로그인하세요."
