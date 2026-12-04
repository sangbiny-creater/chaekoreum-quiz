#!/usr/bin/env python3
"""책자람 도서DB 덤프 -> 문제 풀이 사이트 데이터.

사용법:
  python3 tools/build_data.py <덤프 폴더>

덤프 폴더 구조 (Claude가 ArtifactData 도구로 저장한 그대로):
  <덤프>/books/<bookId>.json            책 정보 문서
  <덤프>/books/<bookId>/quiz/main.json  문제 문서
  <덤프>/covers/<coverId>.<확장자>      표지 이미지 (선택)

공개(published: true)이고 모든 문제가 4지선다형인 책만 내보낸다.
책 본문과 근거 문장은 내보내지 않는다(저작권 보호).
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANGS = {"ko": "한글", "en": "영어"}
GRADES = {"pre": "예비초", "g12": "초1~2", "g34": "초3~4", "g56": "초5~6"}
GRADE_ORDER = ["pre", "g12", "g34", "g56"]
LEVEL_NUM = {"하": 1, "중": 2, "상": 3}


def load(p: Path):
    d = json.loads(p.read_text(encoding="utf-8"))
    return d.get("data", d) if isinstance(d, dict) and "data" in d and "id" in d else d


def is_mc(q):
    ch = q.get("choices")
    return isinstance(ch, list) and len(ch) == 4 and isinstance(q.get("answerIndex"), int) and 0 <= q["answerIndex"] < 4


def main(dump: Path):
    books_dir = dump / "books"
    covers_src = dump / "covers"
    out_books = ROOT / "data" / "books"
    out_covers = ROOT / "covers"
    out_books.mkdir(parents=True, exist_ok=True)
    out_covers.mkdir(parents=True, exist_ok=True)

    index = []
    keep_files = set()
    for bf in sorted(books_dir.glob("*.json")):
        bid = bf.stem
        b = load(bf)
        if not b.get("published"):
            print(f"- 건너뜀(비공개): {b.get('title', bid)}")
            continue
        qf = books_dir / bid / "quiz" / "main.json"
        if not qf.exists():
            print(f"- 건너뜀(문제 없음): {b.get('title', bid)}")
            continue
        items = load(qf).get("items", [])
        if not items or not all(is_mc(q) for q in items):
            print(f"- 건너뜀(4지선다가 아닌 문제 있음): {b.get('title', bid)}")
            continue
        items.sort(key=lambda q: (q.get("chapterNo", 0), q.get("no", 0)))

        chapters = {}
        questions = []
        for q in items:
            no = int(q.get("chapterNo", 0))
            chapters.setdefault(no, {"no": no, "title": q.get("chapterTitle", f"{no}장"), "count": 0})
            chapters[no]["count"] += 1
            questions.append({
                "id": q["id"],
                "chapter": no,
                "no": int(q.get("no", 0)),
                "question": q["question"].strip(),
                "choices": [str(c).strip() for c in q["choices"]],
                "answer": int(q["answerIndex"]),
                # 난이도: 1=하, 2=중, 3=상 (문제 고르기에만 쓰고 화면에는 보이지 않는다)
                "d": LEVEL_NUM.get(q.get("level"), 2),
            })

        cover = ""
        cid = b.get("coverId")
        if cid and covers_src.exists():
            hits = sorted(covers_src.glob(f"{cid}.*"))
            if hits:
                ext = hits[0].suffix.lower() or ".jpg"
                dst = out_covers / f"{bid}{ext}"
                shutil.copyfile(hits[0], dst)
                cover = f"covers/{bid}{ext}"
                keep_files.add(dst.name)
        if not cover:
            old = sorted(out_covers.glob(f"{bid}.*"))
            if old:
                cover = f"covers/{old[0].name}"
                keep_files.add(old[0].name)

        meta = {
            "id": bid,
            "title": b.get("title", ""),
            "author": b.get("author", ""),
            "publisher": b.get("publisher", ""),
            "lang": b.get("lang", "ko"),
            "grade": b.get("grade", "g12"),
            "cover": cover,
            "count": len(questions),
            "chapters": [chapters[k] for k in sorted(chapters)],
            "updatedAt": b.get("updatedAt", 0),
            "createdAt": b.get("createdAt", 0),
            "intro": b.get("intro", ""),
        }
        (out_books / f"{bid}.json").write_text(
            json.dumps({**meta, "questions": questions}, ensure_ascii=False, indent=1), encoding="utf-8")
        index.append(meta)
        print(f"+ 공개: {meta['title']} ({len(questions)}문제, 챕터 {len(meta['chapters'])}개)")

    # 더 이상 공개하지 않는 책 파일 정리
    live = {m["id"] for m in index}
    for f in out_books.glob("*.json"):
        if f.stem not in live:
            f.unlink()
            print(f"- 삭제: data/books/{f.name}")
    for f in out_covers.glob("*"):
        if f.name not in keep_files and f.stem not in live:
            f.unlink()

    index.sort(key=lambda m: (GRADE_ORDER.index(m["grade"]) if m["grade"] in GRADE_ORDER else 9, m["title"]))
    (ROOT / "data" / "books.json").write_text(
        json.dumps({"books": index}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"완료: 책 {len(index)}권")
    import build_seo
    build_seo.main()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]).resolve())
