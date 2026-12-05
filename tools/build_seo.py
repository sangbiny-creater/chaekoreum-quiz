#!/usr/bin/env python3
"""검색엔진용 파일을 만든다 (build_data.py 가 끝에 자동으로 부른다).

  - books/<id>/index.html : 책마다 따로 열리는 소개 페이지 (제목·지은이·출판사·챕터 이름만, 본문·문제 없음)
  - sitemap.xml           : 첫 화면 + 책 소개 페이지 주소
  - index.html            : <!--SEO-HOME-START-->…<!--SEO-HOME-END--> 사이에 소개 문구와 책 목록
                            (앱이 뜨면 화면이 바뀌므로 사람에게는 잠깐만 보이고, 검색엔진은 이 글자를 읽는다)

사용법: python3 tools/build_seo.py
"""
import html
import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from guides import GUIDES

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://book.brown-crab.com"
CSS_V = "20261205a"


def esc(s):
    return html.escape(str(s or ""), quote=True)


def day(ms):
    if not ms:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%d")


def book_page(b):
    bid = b["id"]
    url = f"{SITE}/books/{bid}/"
    title = b["title"]
    by = " · ".join(x for x in [b.get("author"), b.get("publisher")] if x)
    nch = len(b.get("chapters", []))
    desc = f"《{title}》({by}) 독서 퀴즈 — 챕터 {nch}개, {b['count']}문제. 책을 읽고 챕터별 4지선다 문제를 풀며 내용을 잘 이해했는지 확인해 보세요."
    if b.get("intro"):
        desc = b["intro"].strip().replace("\n", " ")[:150]
    cover = f"/{b['cover']}" if b.get("cover") else ""
    img_abs = f"{SITE}{cover}" if cover else f"{SITE}/og.jpg"
    ld = {
        "@context": "https://schema.org",
        "@type": "Book",
        "name": title,
        "url": url,
        "inLanguage": b.get("lang", "ko"),
        "image": img_abs,
    }
    if b.get("author"):
        ld["author"] = {"@type": "Person", "name": b["author"]}
    if b.get("publisher"):
        ld["publisher"] = {"@type": "Organization", "name": b["publisher"]}
    crumbs = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "책자람", "item": f"{SITE}/"},
            {"@type": "ListItem", "position": 2, "name": "도서목록", "item": f"{SITE}/#books"},
            {"@type": "ListItem", "position": 3, "name": title, "item": url},
        ],
    }
    chapters = "\n".join(
        f'<li><span class="no">{c["no"]}</span>{esc(c["title"])}<span class="n">{c["count"]}문제</span></li>'
        for c in b.get("chapters", []))
    ldj = lambda o: json.dumps(o, ensure_ascii=False).replace("<", "\\u003c")
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{esc(title)} 독서 퀴즈 · 책자람</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#1F5D3A">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="book">
<meta property="og:site_name" content="책자람">
<meta property="og:title" content="{esc(title)} 독서 퀴즈 · 책자람">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{img_abs}">
<meta property="og:locale" content="ko_KR">
<script type="application/ld+json">{ldj(ld)}</script>
<script type="application/ld+json">{ldj(crumbs)}</script>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="/style.css?v={CSS_V}">
<style>
.sb{{display:flex;gap:28px;align-items:flex-start;margin-top:12px}}
.sb .cv{{flex:none;width:200px;aspect-ratio:3/4;object-fit:cover;border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.15);background:var(--surface-2)}}
.sb h1{{font-size:30px;font-weight:900}}
.sb dl{{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:14px 0 18px;color:var(--ink-2)}}
.sb dt{{font-weight:700;color:var(--ink)}} .sb dd{{margin:0}}
.sb .go{{display:inline-block;background:var(--accent);color:var(--accent-ink);font-weight:800;font-size:18px;padding:12px 28px;border-radius:999px;text-decoration:none}}
.sch{{margin-top:32px}} .sch h2{{font-size:20px;margin-bottom:8px}}
.sch ol{{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}}
.sch li{{display:flex;gap:12px;align-items:baseline;padding:10px 4px;border-bottom:1px solid var(--line)}}
.sch .no{{flex:none;width:28px;color:var(--ink-3);font-weight:700}} .sch .n{{margin-left:auto;flex:none;color:var(--ink-3);font-size:15px}}
.crumb{{font-size:14px;color:var(--ink-3);margin-top:12px}} .crumb a{{color:inherit}}
@media (max-width:600px){{.sb{{flex-direction:column;align-items:center;text-align:center}} .sb dl{{justify-content:center}} .sb .cv{{width:170px}}}}
</style>
</head>
<body>
<header class="top"><div class="top-in">
  <a class="logo" href="/" aria-label="책자람 홈"><img src="/logo.png" alt="책자람" width="135" height="48"></a>
  <nav class="nav" aria-label="메뉴"><a class="nav-a" href="/">홈</a><a class="nav-a" href="/#books" aria-current="page">도서목록</a><a class="nav-a" href="/#shelf">내 책장</a><a class="nav-a" href="/#log">독서기록</a></nav>
</div></header>
<main class="wrap">
<p class="crumb"><a href="/">홈</a> › <a href="/#books">도서목록</a> › {esc(title)}</p>
<section class="sb">
  {f'<img class="cv" src="{esc(cover)}" alt="{esc(title)} 표지" width="200" height="267">' if cover else ''}
  <div>
    <h1>{esc(title)}</h1>
    <dl>
      {f'<dt>지은이</dt><dd>{esc(b.get("author"))}</dd>' if b.get("author") else ''}
      {f'<dt>출판사</dt><dd>{esc(b.get("publisher"))}</dd>' if b.get("publisher") else ''}
      <dt>독서 퀴즈</dt><dd>챕터 {nch}개 · {b['count']}문제</dd>
    </dl>
    <a class="go" href="/#book/{esc(bid)}">▶ 문제 풀러 가기</a>
  </div>
</section>
<section class="sch">
  <h2>챕터별 문제</h2>
  <ol>
{chapters}
  </ol>
</section>
</main>
<footer class="foot"><a href="/#terms">이용약관</a><span aria-hidden="true">·</span><a href="/#privacy"><b>개인정보 처리방침</b></a><span aria-hidden="true">·</span><span>© BROWN CRAB</span></footer>
</body>
</html>
"""


def guide_page(g, books):
    url = f"{SITE}/guide/{g['slug']}/"
    ldj = lambda o: json.dumps(o, ensure_ascii=False).replace("<", "\\u003c")
    art = {"@context": "https://schema.org", "@type": "Article", "headline": g["h1"], "description": g["desc"],
           "inLanguage": "ko", "url": url, "keywords": g["keywords"],
           "publisher": {"@type": "Organization", "name": "책자람", "url": f"{SITE}/"}}
    faq = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in g["faq"]]}
    secs = "\n".join(f"<h2>{esc(h)}</h2><p>{esc(t)}</p>" for h, t in g["sections"])
    faqs = "\n".join(f"<h3>{esc(q)}</h3><p>{esc(a)}</p>" for q, a in g["faq"])
    others = "".join(f'<li><a href="/guide/{o["slug"]}/">{esc(o["title"])}</a></li>' for o in GUIDES if o is not g)
    bl = "".join(f'<li><a href="/books/{esc(b["id"])}/">{esc(b["title"])}</a></li>' for b in sorted(books, key=lambda x: x["title"]))
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{esc(g['title'])} · 책자람</title>
<meta name="description" content="{esc(g['desc'])}">
<meta name="keywords" content="{esc(g['keywords'])}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#1F5D3A">
<link rel="icon" href="/favicon.ico" sizes="any">
<meta property="og:type" content="article">
<meta property="og:site_name" content="책자람">
<meta property="og:title" content="{esc(g['title'])} · 책자람">
<meta property="og:description" content="{esc(g['desc'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/og.jpg">
<meta property="og:locale" content="ko_KR">
<script type="application/ld+json">{ldj(art)}</script>
<script type="application/ld+json">{ldj(faq)}</script>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="/style.css?v={CSS_V}">
<style>.gd{{max-width:720px}} .gd h1{{font-size:28px;font-weight:900;margin:12px 0}} .gd h2{{font-size:20px;margin:26px 0 6px}} .gd h3{{font-size:17px;margin:16px 0 4px}} .gd p{{line-height:1.75;color:var(--ink-2)}} .gd .go{{display:inline-block;margin:18px 0;background:var(--accent);color:var(--accent-ink);font-weight:800;padding:12px 26px;border-radius:999px;text-decoration:none}} .crumb{{font-size:14px;color:var(--ink-3);margin-top:12px}} .crumb a{{color:inherit}}</style>
</head>
<body>
<header class="top"><div class="top-in">
  <a class="logo" href="/" aria-label="책자람 홈"><img src="/logo.png" alt="책자람" width="135" height="48"></a>
  <nav class="nav" aria-label="메뉴"><a class="nav-a" href="/">홈</a><a class="nav-a" href="/#books">도서목록</a><a class="nav-a" href="/#shelf">내 책장</a><a class="nav-a" href="/#log">독서기록</a></nav>
</div></header>
<main class="wrap gd">
<p class="crumb"><a href="/">홈</a> › 독서 안내 › {esc(g['title'])}</p>
<h1>{esc(g['h1'])}</h1>
<p>{esc(g['desc'])}</p>
{secs}
<a class="go" href="/#books">▶ 무료 독서 퀴즈 풀러 가기</a>
<h2>자주 묻는 질문</h2>
{faqs}
<h2>더 읽어 보기</h2>
<ul>{others}</ul>
<h2>독서 퀴즈가 있는 책</h2>
<ul>{bl}</ul>
</main>
<footer class="foot"><a href="/#terms">이용약관</a><span aria-hidden="true">·</span><a href="/#privacy"><b>개인정보 처리방침</b></a><span aria-hidden="true">·</span><span>© BROWN CRAB</span></footer>
</body>
</html>
"""


def llms_txt(books):
    lines = ["# 책자람 (book.brown-crab.com)", "",
             "> 책자람은 초등학생을 위한 무료 독서 퀴즈 사이트입니다. 아이가 읽은 책의 챕터별 4지선다 문제를 풀며 내용을 이해했는지 확인하고, 푼 책과 점수가 '내 책장'과 '독서기록'에 자동으로 남습니다. 초등 독서 습관, 초등 독서 기록, 초등 독해력 키우기에 쓸 수 있습니다.", "",
             "## 안내 글"]
    lines += [f"- [{g['title']}]({SITE}/guide/{g['slug']}/): {g['desc']}" for g in GUIDES]
    lines += ["", "## 독서 퀴즈가 있는 책"]
    lines += [f"- [{b['title']}]({SITE}/books/{b['id']}/)" + (f" — {b.get('author')}" if b.get('author') else "") + f", {b['count']}문제" for b in sorted(books, key=lambda x: x["title"])]
    return "\n".join(lines) + "\n"


def home_block(books):
    items = "\n".join(
        f'<li><a href="/books/{esc(b["id"])}/">{esc(b["title"])}</a>'
        + (f' — {esc(b.get("author"))}' if b.get("author") else "")
        + f' · {b["count"]}문제</li>'
        for b in sorted(books, key=lambda x: x["title"]))
    guides = "\n".join(f'<li><a href="/guide/{g["slug"]}/">{esc(g["title"])}</a></li>' for g in GUIDES)
    return f"""<!--SEO-HOME-START--><section class="seo-home">
<p class="loading">불러오는 중…</p>
<h1>책자람 · 책으로 생각이 자라는 독서 플랫폼</h1>
<p>책자람은 어린이 독서 퀴즈 사이트예요. 책을 읽고 챕터별 4지선다 문제를 풀며 내용을 잘 이해했는지 확인해 보세요. 푼 책은 내 책장과 독서기록에 차곡차곡 쌓여요.</p>
<p>초등 독서 습관을 기르고, 초등 독서 기록을 쉽게 남기고, 읽은 책으로 초등 독해력을 키울 수 있는 무료 어린이 독서 퀴즈예요.</p>
<h2>독서 안내</h2>
<ul>
{guides}
</ul>
<h2>문제를 풀 수 있는 책 ({len(books)}권)</h2>
<ul>
{items}
</ul>
</section><!--SEO-HOME-END-->"""


def main():
    books = json.loads((ROOT / "data" / "books.json").read_text(encoding="utf-8"))["books"]
    out = ROOT / "books"
    live = set()
    for b in books:
        d = out / b["id"]
        d.mkdir(parents=True, exist_ok=True)
        (d / "index.html").write_text(book_page(b), encoding="utf-8")
        live.add(b["id"])
    if out.exists():
        for d in out.iterdir():
            if d.is_dir() and d.name not in live:
                shutil.rmtree(d)

    for g in GUIDES:
        gd = ROOT / "guide" / g["slug"]
        gd.mkdir(parents=True, exist_ok=True)
        (gd / "index.html").write_text(guide_page(g, books), encoding="utf-8")
    (ROOT / "llms.txt").write_text(llms_txt(books), encoding="utf-8")

    newest = max([b.get("updatedAt", 0) for b in books] or [0])
    urls = [(f"{SITE}/", day(newest), "1.0")] + [
        (f"{SITE}/books/{b['id']}/", day(b.get("updatedAt")), "0.8") for b in books] + [
        (f"{SITE}/guide/{g['slug']}/", day(newest), "0.9") for g in GUIDES]
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <url><loc>{u}</loc><lastmod>{m}</lastmod><priority>{p}</priority></url>\n" for u, m, p in urls)
        + "</urlset>\n", encoding="utf-8")

    ip = ROOT / "index.html"
    s = ip.read_text(encoding="utf-8")
    s2 = re.sub(r"<!--SEO-HOME-START-->.*?<!--SEO-HOME-END-->", lambda m: home_block(books), s, flags=re.S)
    ip.write_text(s2, encoding="utf-8")
    print(f"검색용 파일: 책 페이지 {len(books)}개, sitemap.xml 주소 {len(urls)}개")


if __name__ == "__main__":
    main()
