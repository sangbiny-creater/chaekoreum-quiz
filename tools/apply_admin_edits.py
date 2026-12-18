#!/usr/bin/env python3
"""백오피스에서 고친 내용(edits)을 도서DB 덤프에 옮긴다 — Claude가 '백오피스 수정 반영해 줘' 때 쓴다.

사용법:
  python3 tools/apply_admin_edits.py <edits.json> <덤프 폴더> <출력 폴더>

  edits.json : 백오피스 도서 탭 '동기화'의 'Claude용 변경 기록 (JSON)' 내용 그대로
  덤프 폴더  : ArtifactData 로 받은 도서DB  <덤프>/books/<id>.json, <덤프>/books/<id>/quiz/main.json
  출력 폴더  : 바뀐 책마다 <출력>/<id>.book.json (books/<id> 에 update 할 필드), <출력>/<id>.quiz.json (quiz/main 에 set 할 문서)

도서DB 쪽 값이 백오피스가 고치기 전 값(before)과 다르면 '충돌'로 알려 준다 (그래도 백오피스 값으로 덮는다).
본문 근거(evidence)는 백오피스에 없어서, 백오피스에서 새로 쓴 문제는 evidenceMissing=true 로 넣는다.
"""
import json
import sys
import time
from pathlib import Path

LV = {1: "하", 2: "중", 3: "상"}
BOOK_KEYS = ["title", "author", "publisher", "lang", "grade", "level", "curr"]


def load(p: Path):
    d = json.loads(p.read_text(encoding="utf-8"))
    return d.get("data", d) if isinstance(d, dict) and "data" in d and "id" in d else d


def same_q(item, pub):
    return (item.get("question") == pub["question"] and item.get("choices") == pub["choices"]
            and item.get("answerIndex") == pub["answer"] and item.get("level") == LV.get(pub["d"], "중"))


def main(edits_path: Path, dump: Path, out: Path):
    edits = json.loads(edits_path.read_text(encoding="utf-8"))
    out.mkdir(parents=True, exist_ok=True)
    by_book = {}
    for e in sorted(edits, key=lambda e: e.get("at", 0)):
        by_book.setdefault(e["bookId"], []).append(e)
    now = int(time.time() * 1000)
    conflicts = []
    for bid, es in by_book.items():
        book = load(dump / "books" / f"{bid}.json")
        quiz = load(dump / "books" / bid / "quiz" / "main.json")
        items = {it["id"]: it for it in quiz.get("items", [])}
        chapters = sorted(book.get("chapters") or [], key=lambda c: c["start"])
        patch = {}
        log = []
        for e in es:
            k = e["kind"]
            if k == "book":
                for f, v in e["after"].items():
                    if f in BOOK_KEYS:
                        if book.get(f) != e["before"].get(f):
                            conflicts.append(f"{book.get('title')}: 도서DB의 {f} 가 이미 바뀌어 있었어요 ({book.get(f)!r})")
                        patch[f] = v
                    elif f == "hidden":
                        patch["published"] = not v
                log.append(f"책 정보 {', '.join(e['after'])}")
            elif k == "chapter":
                no, title = e["after"]["no"], e["after"]["title"]
                if 1 <= no <= len(chapters):
                    chapters[no - 1] = {**chapters[no - 1], "title": title}
                    patch["chapters"] = chapters
                for it in items.values():
                    if it.get("chapterNo") == no:
                        it["chapterTitle"] = title
                log.append(f"{no}장 이름 → {title}")
            elif k == "q-edit":
                a, b = e["after"], e["before"]
                it = items.get(a["id"])
                if not it:
                    conflicts.append(f"{book.get('title')}: 문제 {a['id']} 가 도서DB에 없어서 새 문제로 넣었어요")
                    it = items[a["id"]] = new_item(a, chapters)
                elif not same_q(it, b):
                    conflicts.append(f"{book.get('title')}: 문제 {b['chapter']}-{b['no']} 를 도서DB에서도 고쳐 두었어요 → 백오피스 값으로 덮음")
                it.update(question=a["question"], choices=a["choices"], answerIndex=a["answer"], answer=a["choices"][a["answer"]],
                          level=LV.get(a["d"], "중"), quoteFlag=False, no=a["no"])
                log.append(f"문제 {a['chapter']}-{a['no']} 수정")
            elif k == "q-add":
                a = e["after"]
                items[a["id"]] = new_item(a, chapters)
                log.append(f"문제 {a['chapter']}-{a['no']} 추가")
            elif k == "q-del":
                b = e["before"]
                if items.pop(b["id"], None) is None:
                    conflicts.append(f"{book.get('title')}: 지울 문제 {b['chapter']}-{b['no']} 가 도서DB에 이미 없어요")
                log.append(f"문제 {b['chapter']}-{b['no']} 삭제")
        # 챕터 안 번호 다시 매기기
        lst = sorted(items.values(), key=lambda x: (x.get("chapterNo", 0), x.get("no", 0)))
        cnt = {}
        for it in lst:
            cnt[it["chapterNo"]] = cnt.get(it["chapterNo"], 0) + 1
            it["no"] = cnt[it["chapterNo"]]
        patch["quizCount"] = len(lst)
        patch["updatedAt"] = now  # 사이트가 백오피스 값보다 새 정적 데이터를 쓰도록
        (out / f"{bid}.book.json").write_text(json.dumps(patch, ensure_ascii=False), encoding="utf-8")
        (out / f"{bid}.quiz.json").write_text(json.dumps({"items": lst, "updatedAt": now}, ensure_ascii=False), encoding="utf-8")
        print(f"- {book.get('title')} ({bid}): {len(es)}건 · 문제 {len(lst)}개 · " + " / ".join(log))
    for c in conflicts:
        print("! 충돌:", c)
    print("완료:", len(by_book), "권")


def new_item(a, chapters):
    no = a["chapter"]
    ch = chapters[no - 1] if 1 <= no <= len(chapters) else {}
    return {"id": a["id"], "chapterNo": no, "chapterTitle": a.get("chapterTitle") or ch.get("title", f"{no}장"), "no": a["no"],
            "question": a["question"], "choices": a["choices"], "answerIndex": a["answer"], "answer": a["choices"][a["answer"]],
            "level": LV.get(a["d"], "중"), "evidence": "", "evidenceMissing": True, "pageLabel": None,
            "pageOrder": ch.get("start"), "quoteFlag": False}


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
