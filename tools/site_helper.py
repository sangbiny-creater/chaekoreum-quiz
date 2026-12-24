#!/usr/bin/env python3
"""책자람 사이트 올리기 도우미 (Mac Claude 앱의 로컬 MCP 서버).

도서DB 아티팩트의 '책자람 사이트에 올리기' 버튼이 이 도우미를 부른다.
- site_status : 사이트에 올라가 있는 책과 그 updatedAt 을 알려 준다.
- publish_books : 바뀐 책만 data/books/<id>.json·covers 에 쓰고, books.json·소개 페이지를 다시 만든 뒤
                  git 커밋·푸시한다(GitHub Pages 가 배포).

책 본문과 근거 문장은 받지도 쓰지도 않는다: 아래 허용된 칸만 남긴다.
등록: Claude 앱 설정(claude_desktop_config.json)의 mcpServers 에 "chaekoreum-site" 로 넣는다.
"""
import base64
import contextlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
META_KEYS = ["id", "title", "author", "publisher", "lang", "tl", "level", "curr", "cover", "count", "chapters",
             "updatedAt", "createdAt", "intro"]
Q_KEYS = ["id", "chapter", "no", "question", "choices", "answer", "d", "p"]
CH_KEYS = ["no", "title", "label", "count", "pages", "start"]
ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
# build_seo.py 가 만드는 파일은 모두 여기 있어야 사이트에 올라간다
PUBLISH_PATHS = ["data", "covers", "books", "series", "theme", "grade", "guide",
                 "index.html", "404.html", "feed.xml", "llms.txt", "sitemap*.xml"]


def git(*args):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)}: {(r.stderr or r.stdout).strip()[:400]}")
    return r.stdout.strip()


def read_index():
    return json.loads((ROOT / "data" / "books.json").read_text(encoding="utf-8")).get("books", [])


def site_status(_args):
    return {"books": {b["id"]: b.get("updatedAt", 0) for b in read_index()}, "count": len(read_index())}


def clean_book(b):
    bid = str(b.get("id", ""))
    if not ID_RE.match(bid):
        raise ValueError(f"책 id가 이상해요: {bid!r}")
    qs = []
    for q in b.get("questions") or []:
        ch = q.get("choices")
        if not (isinstance(ch, list) and len(ch) == 4 and isinstance(q.get("answer"), int) and 0 <= q["answer"] < 4):
            raise ValueError(f"{b.get('title', bid)}: 4지선다가 아닌 문제가 있어요")
        qs.append({k: q[k] for k in Q_KEYS if k in q})
    if not qs:
        raise ValueError(f"{b.get('title', bid)}: 게시된 문제가 없어요")
    meta = {k: b[k] for k in META_KEYS if b.get(k) not in (None, "")}
    for k in ("title", "author", "publisher", "lang", "cover", "intro"):
        meta.setdefault(k, "")
    meta["id"] = bid
    meta["chapters"] = [{k: c[k] for k in CH_KEYS if k in c} for c in (b.get("chapters") or [])]
    meta["count"] = len(qs)
    return meta, qs


def publish_books(args):
    """책을 나눠 보낼 수 있다: first=True 인 첫 호출에서 저장소를 받아 오고, finish=True 인 마지막 호출에서 커밋·푸시한다."""
    books = args.get("books") or []
    covers = {c.get("id"): c for c in (args.get("covers") or [])}
    remove = [r for r in (args.get("remove") or []) if ID_RE.match(str(r))]
    if args.get("first", True):
        # 다른 곳에서 푸시한 것이 있으면 먼저 받아 온다
        git("pull", "--ff-only", "--quiet")

    out_books = ROOT / "data" / "books"
    out_covers = ROOT / "covers"
    for raw in books:
        meta, qs = clean_book(raw)
        bid = meta["id"]
        c = covers.get(bid)
        if c and c.get("data"):
            ext = "." + (re.sub(r"[^a-z]", "", str(c.get("ext", "jpg")).lower())[:4] or "jpg")
            for old in out_covers.glob(f"{bid}.*"):
                old.unlink()
            (out_covers / f"{bid}{ext}").write_bytes(base64.b64decode(c["data"]))
            meta["cover"] = f"covers/{bid}{ext}"
        else:
            old = sorted(out_covers.glob(f"{bid}.*"))
            meta["cover"] = f"covers/{old[0].name}" if old else ""
        (out_books / f"{bid}.json").write_text(
            json.dumps({**meta, "questions": qs}, ensure_ascii=False, indent=1), encoding="utf-8")
    # 글자 수준(tl): 도서DB가 본문 글자 수로 매긴 내부 값. 바뀐 책이 아니어도 값만 맞춰 둔다 (화면에는 안 보임)
    levels = {k: int(v) for k, v in (args.get("levels") or {}).items() if ID_RE.match(str(k)) and str(v).isdigit()}
    for bid, lv in levels.items():
        f = out_books / f"{bid}.json"
        if not f.exists():
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        if d.get("tl") != lv:
            d["tl"] = lv
            f.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    if not args.get("finish", True):
        return {"ok": True, "staged": len(books)}

    before = {b["id"]: b.get("title", "") for b in read_index()}
    for bid in remove:
        for f in [out_books / f"{bid}.json", *out_covers.glob(f"{bid}.*")]:
            if f.exists():
                f.unlink()
    # 목록은 data/books 의 파일들로 다시 만든다 (문제는 빼고 책 정보만)
    lst = []
    for f in out_books.glob("*.json"):
        d = json.loads(f.read_text(encoding="utf-8"))
        d.pop("questions", None)
        d.pop("grade", None)  # 학년 분류는 없앴다 (2026-12-20)
        lst.append(d)
    lst.sort(key=lambda m: m.get("title", ""))
    (ROOT / "data" / "books.json").write_text(json.dumps({"books": lst}, ensure_ascii=False, indent=1), encoding="utf-8")

    import build_seo
    with contextlib.redirect_stdout(sys.stderr):
        build_seo.main()

    git("add", "-A", "--", *PUBLISH_PATHS)
    changed = git("diff", "--cached", "--name-only").splitlines()
    if not changed:
        return {"ok": True, "message": "사이트와 내용이 같아서 바꿀 것이 없었어요", "total": len(lst)}
    ids = {Path(x).stem for x in changed if x.startswith("data/books/")}
    now = {m["id"]: m.get("title", "") for m in lst}
    added = [now[i] for i in ids if i in now and i not in before]
    updated = [now[i] for i in ids if i in now and i in before]
    removed = [before[i] for i in ids if i not in now and i in before]
    short = lambda xs: ", ".join(xs[:8]) + (" 외" if len(xs) > 8 else "")
    parts = ([f"새 책 {len(added)}권: {short(added)}"] if added else []) + \
            ([f"수정 {len(updated)}권: {short(updated)}"] if updated else []) + \
            ([f"내림 {len(removed)}권: {short(removed)}"] if removed else [])
    msg = "도서DB에서 올림 — " + (" / ".join(parts) or "소개 페이지 갱신") + f" ({len(lst)}권)"
    git("commit", "-q", "-m", msg, "--", *PUBLISH_PATHS)
    git("push", "-q")
    return {"ok": True, "message": msg, "added": added, "updated": updated, "removed": removed, "total": len(lst)}


TOOLS = {
    "site_status": (site_status, "책자람 사이트에 올라가 있는 책 id와 updatedAt 목록", {"type": "object", "properties": {}}, {"readOnlyHint": True}),
    "publish_books": (publish_books, "바뀐 책만 책자람 사이트 저장소에 쓰고 커밋·푸시한다 (본문·근거 문장 없음)", {
        "type": "object",
        "properties": {
            "books": {"type": "array", "items": {"type": "object"}, "description": "사이트용 책 JSON (meta + questions)"},
            "covers": {"type": "array", "items": {"type": "object"}, "description": "[{id, ext, data(base64)}]"},
            "remove": {"type": "array", "items": {"type": "string"}, "description": "사이트에서 내릴 책 id"},
            "first": {"type": "boolean", "description": "첫 호출이면 true (저장소를 먼저 받아 옴)"},
            "finish": {"type": "boolean", "description": "마지막 호출이면 true (목록·소개 페이지를 만들고 커밋·푸시)"},
        },
    }, {"readOnlyHint": False, "destructiveHint": False}),
}


def reply(mid, result=None, error=None):
    msg = {"jsonrpc": "2.0", "id": mid}
    if error is not None:
        msg["error"] = error
    else:
        msg["result"] = result
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        mid, method, params = req.get("id"), req.get("method"), req.get("params") or {}
        if mid is None:
            continue  # 알림
        if method == "initialize":
            reply(mid, {"protocolVersion": params.get("protocolVersion", "2024-11-05"),
                        "capabilities": {"tools": {}},
                        "serverInfo": {"name": "chaekoreum-site", "version": "1.0"}})
        elif method == "ping":
            reply(mid, {})
        elif method == "tools/list":
            reply(mid, {"tools": [{"name": n, "description": d, "inputSchema": s, "annotations": an} for n, (_, d, s, an) in TOOLS.items()]})
        elif method == "tools/call":
            name = params.get("name")
            if name not in TOOLS:
                reply(mid, error={"code": -32602, "message": f"모르는 도구: {name}"})
                continue
            try:
                res = TOOLS[name][0](params.get("arguments") or {})
                reply(mid, {"content": [{"type": "text", "text": json.dumps(res, ensure_ascii=False)}], "structuredContent": res})
            except Exception as e:
                reply(mid, {"content": [{"type": "text", "text": str(e)}], "isError": True})
        else:
            reply(mid, error={"code": -32601, "message": f"지원하지 않는 요청: {method}"})


if __name__ == "__main__":
    main()
