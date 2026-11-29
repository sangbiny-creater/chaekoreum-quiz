# 책오름 문제 풀기

아이들이 읽은 책으로 4지선다 독서 퀴즈를 푸는 사이트입니다.
문제는 책오름 도서DB(claude.ai 아티팩트)에서 만들고, 여기에는 **공개로 표시한 책**의 문제만 올라갑니다.

- 책 본문과 근거 문장은 올리지 않습니다. 문제, 보기, 정답, 힌트 쪽 번호만 올라갑니다.
- 점수(최고 기록)는 각 기기의 브라우저에만 저장됩니다. 로그인이나 개인정보 수집이 없습니다.

## 새 책 올리는 방법

1. 도서DB에서 문제를 4지선다로 만들고, 책 화면의 **문제 사이트에 공개** 버튼을 누릅니다.
2. Claude에게 "책오름 문제 사이트 업데이트해 줘"라고 말합니다.

Claude가 하는 일:

1. `ArtifactData`로 `books` 컬렉션과 각 책의 `books/<id>/quiz/main`을 덤프 폴더에 저장하고, 표지 에셋을 `<덤프>/covers/<coverId>.jpg`로 받습니다.
2. `python3 tools/build_data.py <덤프 폴더>`를 실행해 `data/`와 `covers/`를 다시 만듭니다.
3. 커밋하고 `main`에 푸시합니다. GitHub Pages가 1~2분 안에 반영합니다.

## 파일

- `index.html`, `style.css`, `app.js`: 사이트 (빌드 도구 없음)
- `data/books.json`: 책 목록
- `data/books/<id>.json`: 책별 문제
- `covers/`: 표지
- `tools/build_data.py`: 도서DB 덤프 → 사이트 데이터
