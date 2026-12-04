# 책자람 문제 풀기

https://book.brown-crab.com

아이들이 읽은 책으로 4지선다 독서 퀴즈를 푸는 사이트입니다.
문제는 책자람 도서DB(claude.ai 아티팩트)에서 만들고, 여기에는 **공개로 표시한 책**의 문제만 올라갑니다.

- 책 본문과 근거 문장은 올리지 않습니다. 문제, 보기, 정답, 난이도만 올라갑니다.
- 로그인 없이도 문제를 풀 수 있고, 기록은 로그인한 사용자만 저장됩니다 (Firebase `brown-crab-chaekoreum`).

## 화면

- 홈(`#`): 로고·메뉴, 큰 그림(배경 3장이 9초마다 바뀜) 위에 인사말·검색창·프로필 카드, 그 아래 인기·신규·추천 도서 줄
- 도서목록(`#books`, `?q=검색어`, `?sort=popular|new|pick`), 내 책장(`#shelf`), 독서기록(`#log`)
- 계정 설정(`#account`), 이용약관(`#terms`), 개인정보 처리방침(`#privacy`)
- 읽은 책 = 문제를 끝까지 푼 책, 포인트 = 처음 맞힌 문제마다 1P
- 인기 도서는 서버 통계가 없어서 이 기기에서 많이 푼 순 → 문제 수 순으로 정한다
- 그림 파일과 GPT 프롬프트는 `img/PROMPTS.md`

## 문제 고르기

- 책 화면에서 읽은 챕터(전체 또는 여러 챕터)와 문제 수(5·10·15·20·모두)를 고릅니다.
- 고른 챕터의 문제 가운데 그 수만큼 무작위로 뽑고, 이야기 순서대로 냅니다.
- 난이도 '상' 문제는 뽑은 문제의 4분의 1이 되도록 맞춥니다 (그만큼 없으면 있는 만큼).
- 난이도는 화면에 보이지 않습니다. 도서DB에서 문제를 관리할 때만 씁니다.

난이도 기준 (도서DB와 같음):

- 하: 읽다 보면 여러 번 나와서 쉽게 풀 수 있는 문제
- 중: 챕터 전체 흐름(맥락)을 알면 풀 수 있는 문제
- 상: 본문에 한 번 나온 문구로 푸는 문제. 챕터당 1문제까지

## 새 책 올리는 방법

1. 도서DB에서 문제를 4지선다로 만들고, 책 화면의 **문제 사이트에 공개** 버튼을 누릅니다.
2. Claude에게 "책자람 문제 사이트 업데이트해 줘"라고 말합니다.

Claude가 하는 일:

1. `ArtifactData`로 `books` 컬렉션과 각 책의 `books/<id>/quiz/main`을 덤프 폴더에 저장하고, 표지 에셋을 `<덤프>/covers/<coverId>.jpg`로 받습니다.
2. `python3 tools/build_data.py <덤프 폴더>`를 실행해 `data/`와 `covers/`를 다시 만듭니다.
3. 커밋하고 `main`에 푸시합니다. GitHub Pages가 1~2분 안에 반영합니다.

## 도메인

- `book.brown-crab.com`: 가비아 DNS에 `book` CNAME → `sangbiny-creater.github.io.` 레코드, 저장소의 `CNAME` 파일.

## 파일

- `index.html`, `style.css`, `app.js`: 사이트 (빌드 도구 없음). `app.js`나 `style.css`를 고치면 `index.html`의 `?v=` 날짜도 바꿔서 브라우저 캐시를 피한다.
- `data/books.json`: 책 목록
- `data/books/<id>.json`: 책별 문제 (`d`: 난이도 1=하, 2=중, 3=상)
- `covers/`: 표지
- `tools/build_data.py`: 도서DB 덤프 → 사이트 데이터

## 회원 (Firebase)

- 가입: 이메일(인증 메일의 버튼을 눌러야 끝남) 또는 구글 → 약관 동의(이용약관·개인정보 수집 동의 필수, 처리방침 표시) → 첫 사용자(이름·캐릭터)
- 계정(보호자) 하나에 사용자 5명까지: `accounts/{uid}/profiles/p1~p5`, 푼 기록은 `…/profiles/{pid}/plays`. 즐겨찾기·맞힌 문제·오답노트는 사용자 문서 안에
- 사용자 삭제: 그 사용자 기록만 지움, 1명은 꼭 남김. 계정 삭제: 비밀번호(구글은 다시 로그인) 확인 뒤 모든 사용자·기록·로그인 계정 삭제
- 비밀번호 찾기: 이메일(아이디)을 넣으면 그 이메일로 새 비밀번호를 정하는 메일. 비밀번호 변경: 아이디·지금 비밀번호·새 비밀번호 2번
- 처음 사용자를 만들 때, 예전에 이 기기 브라우저에 저장된 기록이 있으면 가져온다
- 규칙: `firestore.rules` (본인만 읽고 쓰기, 관리자는 읽기 + 이용 정지만)
- 설정값: `firebase-config.js` (null 이면 로그인 '준비 중'). `fb.js` 는 사이트·백오피스 공용

## 백오피스 (`/admin/`)

https://book.brown-crab.com/admin/ — 회원 목록·상세(사용자·기록 요약)·이용 정지, 약관 3종 편집(저장할 때마다 새 버전, '다시 동의 받기'). 관리자 = Firestore `admins/{이메일}` 문서가 있는 구글 계정. 입구: https://brown-crab.com/admin/

## 로컬에서 시험

```bash
~/Documents/timeattack/timeattack-korean-history/node_modules/.bin/firebase emulators:start --only auth,firestore --project demo-chaekoreum
python3 -m http.server 5180
```

localhost 에서 열면 자동으로 에뮬레이터(Auth 9099 · Firestore 8086)에 붙는다. 인증 메일은 http://127.0.0.1:4010 의 Auth 탭에서 링크를 볼 수 있다.
