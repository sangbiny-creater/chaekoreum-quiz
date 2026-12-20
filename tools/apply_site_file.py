#!/usr/bin/env python3
"""도서DB '사이트용 파일 내려받기'로 받은 책자람_사이트_*.json 으로 사이트를 올린다.

쓰는 법: python3 tools/apply_site_file.py [파일]   (파일을 안 주면 ~/Downloads 의 가장 새 파일)
- 사이트 books.json 의 updatedAt 과 같은 책은 건너뛰고, 바뀐 책만 쓴다.
- 파일의 published(공개 책 id 목록)에 없는 사이트 책은 내린다.
- 파일의 levels(책별 글자 수준, 내부용)가 사이트와 다르면 그 값만 맞춘다.
- 실제 쓰기·커밋·푸시는 site_helper.publish_books 가 한다 (본문·근거 문장은 받지 않음).
"""
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_helper  # noqa: E402


def newest_download():
    import unicodedata  # macOS는 한글 파일 이름을 NFD로 저장한다
    files = sorted((f for f in Path.home().joinpath("Downloads").glob("*.json")
                    if unicodedata.normalize("NFC", f.name).startswith("책자람_사이트_")), key=lambda p: p.stat().st_mtime)
    if not files:
        sys.exit("~/Downloads 에 책자람_사이트_*.json 파일이 없어요.")
    return files[-1]


def main():
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else newest_download()
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("kind") != "chaekoreum-site":
        sys.exit(f"{path.name}: 책자람 사이트 파일이 아니에요.")
    site_helper.git("pull", "--ff-only", "--quiet")
    index = site_helper.read_index()
    site = {b["id"]: b.get("updatedAt", 0) for b in index}
    tls = {b["id"]: b.get("tl") for b in index}
    books = [b for b in data.get("books", []) if site.get(b.get("id")) != b.get("updatedAt")]
    ids = {b["id"] for b in books}
    covers = [c for c in data.get("covers", []) if c.get("id") in ids]
    published = set(data.get("published") or [])
    remove = [i for i in site if published and i not in published]
    levels = {k: v for k, v in (data.get("levels") or {}).items() if k in site and tls.get(k) != v and k not in ids}
    print(f"파일: {path.name} · 파일 속 책 {len(data.get('books', []))}권 → 올릴 책 {len(books)}권, 내릴 책 {len(remove)}권, 글자 수준만 맞출 책 {len(levels)}권")
    if not books and not remove and not levels:
        print("사이트와 같아요. 바꿀 것이 없어요.")
        return
    res = site_helper.publish_books({"books": books, "covers": covers, "remove": remove, "levels": levels, "first": False, "finish": True})
    print(json.dumps(res, ensure_ascii=False)[:600])
    verify(len(published) or None)


def verify(expect):
    """Pages 배포가 끝날 때까지 기다린 뒤 실제 사이트의 책 수를 확인하고 검색엔진에 알린다."""
    head = site_helper.git("rev-parse", "HEAD")
    for _ in range(30):
        r = subprocess.run(["gh", "api", "repos/sangbiny-creater/chaekoreum-quiz/pages/builds/latest",
                            "--jq", ".status+\" \"+.commit"], capture_output=True, text=True)
        st = r.stdout.strip()
        if st == f"built {head}":
            break
        time.sleep(15)
    else:
        print(f"배포가 아직 안 끝났어요: {st}")
        return
    live = json.load(urllib.request.urlopen(f"https://book.brown-crab.com/data/books.json?t={int(time.time())}"))["books"]
    print(f"사이트 반영 확인: 책 {len(live)}권" + (f" (도서DB 공개 {expect}권)" if expect else ""))
    root = site_helper.ROOT
    key = (root / "tools" / "indexnow_key").read_text().strip()
    urls = re.findall(r"<loc>([^<]+)</loc>", (root / "sitemap.xml").read_text(encoding="utf-8"))
    body = json.dumps({"host": "book.brown-crab.com", "key": key,
                       "keyLocation": f"https://book.brown-crab.com/{key}.txt", "urlList": urls}).encode()
    try:
        urllib.request.urlopen(urllib.request.Request("https://api.indexnow.org/indexnow", data=body,
                               headers={"Content-Type": "application/json; charset=utf-8"}))
        print("검색엔진에 알림: 완료")
    except Exception as e:
        print(f"검색엔진 알림 실패: {e}")


if __name__ == "__main__":
    main()
