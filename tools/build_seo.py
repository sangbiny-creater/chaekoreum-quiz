#!/usr/bin/env python3
"""검색엔진용 정적 페이지를 만든다 (build_data.py·사이트 도우미가 끝에 자동으로 부른다).

data/books.json(공개 책만 들어 있음)만 읽는다. 책 본문·문제·정답·근거 문장은 이 파일에 없으므로 여기서 만드는
어떤 페이지에도 들어갈 수 없다.

만드는 것
  - books/<id>/index.html     책 소개 페이지 (표지·지은이·출판사·챕터·독후활동 질문·관련 책·같은 시리즈)
  - books/index.html          전체 도서 목록 (많아지면 books/page/<n>/ 로 나눔)
  - grade/<학년>/index.html    학년별 독서 퀴즈
  - series/<slug>/, theme/<slug>/   시리즈·주제 모음 (tools/series.py, 3권 이상일 때만)
  - guide/<slug>/, guide/index.html 독서 안내 글 (tools/guides.py)
  - 404.html · sitemap.xml · feed.xml(RSS) · llms.txt
  - index.html 의 <!--SEO-HOME-START-->…<!--SEO-HOME-END--> 사이 (앱이 뜨기 전 첫 화면 글)

사용법: python3 tools/build_seo.py
"""
import hashlib
import html
import json
import re
import shutil
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from guides import GUIDES
from series import GROUPS, MIN_BOOKS, groups_of, is_nonfiction, series_no

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://book.brown-crab.com"
CSS_V = "20261219s"
PER_PAGE = 200          # 도서 목록 한 쪽에 보일 책 수
SITEMAP_MAX = 40000     # 사이트맵 한 파일 최대 주소 수(구글 한도 50,000)
GRADES = {"g12": ("1-2", "초등 1~2학년", "초등 저학년"), "g34": ("3-4", "초등 3~4학년", "초등 중학년"),
          "g56": ("5-6", "초등 5~6학년", "초등 고학년")}

esc = lambda s: html.escape(str(s or ""), quote=True)
ldj = lambda o: json.dumps(o, ensure_ascii=False).replace("<", "\\u003c")


def day(ms):
    if not ms:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%d")


def josa(word, pair):
    """받침에 맞는 조사: josa('떡집', '을를') → '을'."""
    w = re.sub(r"[^0-9A-Za-z가-힣]+$", "", re.sub(r"\(.*?\)$", "", str(word)).strip())
    c = w[-1:] if w else ""
    if "가" <= c <= "힣":
        has = (ord(c) - 0xAC00) % 28 != 0
    elif c.isdigit():
        has = c in "013678"
    else:
        has = c.lower() in "lmnr"
    return pair[0] if has else pair[1]


def h(s):
    return int(hashlib.md5(s.encode()).hexdigest(), 16)


def people(author):
    """'인숙민 글, 차상미 그림' → (['인숙민'], ['차상미']). 옮긴이·편역은 빼고 지은이·그린이만."""
    writers, artists = [], []
    for seg in re.split(r"[,，]", author or ""):
        seg = seg.strip()
        if not seg or re.search(r"옮김|번역|편역|편저|역음|만화", seg):
            continue
        role_art = "그림" in seg and not re.search(r"글\s*[·,]?\s*그림|글·그림", seg)
        name = re.sub(r"\(.*?\)|원작|글\s*·\s*그림|글·그림|지음|동화|그림|글|저", " ", seg)
        name = re.sub(r"\s+", " ", name).strip(" ·")
        if not name:
            continue
        for nm in [x.strip() for x in name.split("·") if x.strip()]:
            (artists if role_art else writers).append(nm)
        if re.search(r"글\s*·\s*그림|글·그림|글, 그림", seg):
            artists.append(name)
    return writers, artists


# ---------------------------------------------------------------- 공통 틀
CSS = """
.crumb{font-size:14px;color:var(--ink-3);margin-top:12px} .crumb a{color:inherit}
.pg h1{font-size:28px;font-weight:900;margin:12px 0 8px} .pg h2{font-size:20px;margin:30px 0 8px} .pg h3{font-size:17px;margin:16px 0 4px}
.pg p,.pg li{line-height:1.75;color:var(--ink-2)} .pg .lead{font-size:17px}
.go{display:inline-block;background:var(--accent);color:var(--accent-ink)!important;font-weight:800;font-size:18px;padding:12px 28px;border-radius:999px;text-decoration:none}
.sb{display:flex;gap:28px;align-items:flex-start;margin-top:12px}
.sb .cv{flex:none;width:200px;aspect-ratio:3/4;object-fit:cover;border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.15);background:var(--surface-2)}
.sb h1{font-size:30px;font-weight:900;margin:0 0 4px}
.sb dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:14px 0 18px;color:var(--ink-2)}
.sb dt{font-weight:700;color:var(--ink)} .sb dd{margin:0}
.acts{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.share{border:1px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-weight:700;padding:11px 18px;border-radius:999px;cursor:pointer}
.sch ol{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.sch li{display:flex;gap:12px;align-items:baseline;padding:10px 4px;border-bottom:1px solid var(--line)}
.sch .no{flex:none;width:28px;color:var(--ink-3);font-weight:700} .sch .n{margin-left:auto;flex:none;color:var(--ink-3);font-size:15px}
.box{background:var(--surface-2);border-radius:14px;padding:4px 20px 12px;margin-top:22px}
.grid{list-style:none;padding:0;margin:8px 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:16px}
.grid a{display:block;text-decoration:none;color:var(--ink);font-weight:700;font-size:15px;line-height:1.4}
.grid img{display:block;width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px;background:var(--surface-2);margin-bottom:6px}
.grid small{display:block;color:var(--ink-3);font-weight:400}
.links{padding-left:20px} .chips{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0}
.chips a{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:6px 14px;text-decoration:none;font-weight:700}
.pager{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}
.gd{max-width:760px}
@media (max-width:600px){.sb{flex-direction:column;align-items:center;text-align:center} .sb dl{justify-content:center} .sb .cv{width:170px} .acts{justify-content:center}}
"""

NAV = [("/", "홈"), ("/books/", "도서목록"), ("/guide/", "독서 안내"), ("/#log", "독서기록")]


def page(*, path, title, desc, body, og_type="website", image=None, ld=(), robots="index,follow", cur=None, extra_head=""):
    url = f"{SITE}{path}"
    image = image or f"{SITE}/og.jpg"
    nav = "".join(f'<a class="nav-a" href="{u}"' + (' aria-current="page"' if u == cur else "") + f">{t}</a>" for u, t in NAV)
    lds = "".join(f'<script type="application/ld+json">{ldj(o)}</script>\n' for o in ld)
    canon = f'<link rel="canonical" href="{url}">\n' if robots.startswith("index") else ""
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<meta name="robots" content="{robots}">
{canon}<meta name="theme-color" content="#1F5D3A">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="책자람 새 소식" href="{SITE}/feed.xml">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="책자람">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{esc(image)}">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{esc(image)}">
{lds}{extra_head}<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="/style.css?v={CSS_V}">
<style>{CSS}</style>
</head>
<body>
<header class="top"><div class="top-in">
  <a class="logo" href="/" aria-label="책자람 홈"><img src="/logo.png" alt="책자람" width="135" height="48"></a>
  <nav class="nav" aria-label="메뉴">{nav}</nav>
</div></header>
<main class="wrap pg">
{body}
</main>
<footer class="foot"><a href="/books/">도서목록</a><span aria-hidden="true">·</span><a href="/guide/">독서 안내</a><span aria-hidden="true">·</span><a href="/#terms">이용약관</a><span aria-hidden="true">·</span><a href="/#privacy"><b>개인정보 처리방침</b></a><span aria-hidden="true">·</span><span>© BROWN CRAB</span></footer>
</body>
</html>
"""


def crumbs(*items):
    """items: (이름, 경로 또는 None)"""
    html_ = ' › '.join(f'<a href="{p}">{esc(n)}</a>' if p else esc(n) for n, p in items)
    ld = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, **({"item": f"{SITE}{p}"} if p else {})}
        for i, (n, p) in enumerate(items)]}
    return f'<p class="crumb">{html_}</p>', ld


def card(b, show_author=True):
    sub = (esc(b.get("author")) + " · " if show_author and b.get("author") else "") + f'{b["count"]}문제'
    img = f'<img src="/{esc(b["cover"])}" alt="{esc(b["title"])} 표지" width="130" height="173" loading="lazy" decoding="async">' if b.get("cover") else ""
    return f'<li><a href="/books/{esc(b["id"])}/">{img}{esc(b["title"])}<small>{sub}</small></a></li>'


def grid(books, **kw):
    return '<ul class="grid">' + "".join(card(b, **kw) for b in books) + "</ul>"


def item_list(name, path, books):
    return {"@context": "https://schema.org", "@type": "ItemList", "name": name, "url": f"{SITE}{path}",
            "numberOfItems": len(books), "itemListElement": [
                {"@type": "ListItem", "position": i + 1, "url": f"{SITE}/books/{b['id']}/", "name": b["title"]}
                for i, b in enumerate(books)]}


SHARE_JS = """<script>document.addEventListener('click',function(e){var b=e.target.closest('.share');if(!b)return;var d={title:document.title,url:b.dataset.url};
if(navigator.share){navigator.share(d).catch(function(){});}else if(navigator.clipboard){navigator.clipboard.writeText(d.url).then(function(){b.textContent='링크를 복사했어요';});}});</script>"""


# ---------------------------------------------------------------- 책 소개 페이지
def ch_name(c):
    t = (c.get("title") or "").strip()
    return t or f'{c["no"]}장'


def activities(b):
    """책마다 다른 독후활동 질문 (챕터 제목·책 종류에 맞춰). 줄거리를 지어내지 않는다."""
    chs = [c for c in b.get("chapters", []) if (c.get("title") or "").strip()] or b.get("chapters", [])
    if not chs:
        return []
    first, mid, last = ch_name(chs[0]), ch_name(chs[len(chs) // 2]), ch_name(chs[-1])
    t = b["title"]
    tb = f"《{t}》{josa(t, '을를')}"
    one = len(chs) < 3  # 챕터가 거의 없으면 챕터 이름 없이 묻는다
    k = h(b["id"])
    if b.get("lang") == "en":
        pool = [f"Pick your favorite chapter (for example, “{mid}”) and tell someone what happened in it, in English or Korean.",
                f"“{first}” — 첫 챕터를 읽고 새로 알게 된 영어 낱말 세 개를 적어 보세요.",
                f"마지막 챕터 “{last}”까지 읽고, 이야기를 한국어 세 문장으로 요약해 보세요."]
        return pool
    if is_nonfiction(b):
        pool = [f"‘{first}’ 부분을 읽고 새로 알게 된 사실 세 가지를 적어 보세요.",
                f"‘{mid}’에서 가장 놀라웠던 내용을 가족에게 설명해 보세요. 설명할 수 있으면 제대로 이해한 거예요.",
                f"{tb} 다 읽고 더 궁금해진 점 한 가지를 정해 찾아보세요.",
                f"마지막 부분 ‘{last}’까지의 내용을 마인드맵이나 연표로 정리해 보세요."]
    else:
        pool = [f"첫 챕터 ‘{first}’를 읽고, 이야기가 시작될 때 주인공이 어떤 상황이었는지 한 문장으로 말해 보세요.",
                f"‘{mid}’ 챕터에서 가장 기억에 남는 장면을 그림 한 장으로 그려 보세요.",
                f"마지막 챕터 ‘{last}’까지 읽은 뒤, 처음과 비교해 주인공이 어떻게 달라졌는지 이야기해 보세요.",
                f"챕터 제목 ‘{mid}’{josa(mid, '이가')} 왜 붙었을지 생각해 보고, 내가 새 제목을 짓는다면 무엇으로 할지 정해 보세요.",
                "등장인물 한 명을 골라 그 인물에게 하고 싶은 말을 짧은 편지로 써 보세요.",
                f"{tb} 친구에게 추천하는 세 줄 광고를 만들어 보세요. 줄거리를 다 말하지 않는 것이 요령이에요."]
    if one:
        if is_nonfiction(b):
            pool = [f"{tb} 읽고 새로 알게 된 사실 세 가지를 적어 보세요.", f"가장 놀라웠던 내용을 가족에게 설명해 보세요. 설명할 수 있으면 제대로 이해한 거예요.",
                    f"{tb} 다 읽고 더 궁금해진 점 한 가지를 정해 찾아보세요.", "읽은 내용을 마인드맵으로 정리해 보세요."]
        else:
            pool = [f"{tb} 읽고, 이야기가 시작될 때 주인공이 어떤 상황이었는지 한 문장으로 말해 보세요.",
                    "가장 기억에 남는 장면을 그림 한 장으로 그려 보세요.",
                    "이야기의 처음과 끝을 비교해 주인공이 어떻게 달라졌는지 이야기해 보세요.",
                    "등장인물 한 명을 골라 그 인물에게 하고 싶은 말을 짧은 편지로 써 보세요.",
                    f"{tb} 친구에게 추천하는 세 줄 광고를 만들어 보세요. 줄거리를 다 말하지 않는 것이 요령이에요."]
    # 첫·끝 질문은 꼭 넣고, 가운데 하나는 책마다 다르게 고른다
    picks = [pool[0], pool[2 if len(pool) > 2 else -1]]
    rest = [q for q in pool if q not in picks]
    picks.insert(1, rest[k % len(rest)])
    return picks


def related(b, books, gs):
    out, seen = [], {b["id"]}
    for g in gs:  # 같은 시리즈·주제는 따로 보여 주므로 여기서는 다른 책 위주
        seen |= {x["id"] for x in g["books"]}
    w = set(people(b.get("author"))[0])
    same_author = [x for x in books if x["id"] not in seen and w & set(people(x.get("author"))[0])]
    same_grade = sorted((x for x in books if x["id"] not in seen and x.get("grade") == b.get("grade")),
                        key=lambda x: h(b["id"] + x["id"]))
    for x in same_author + same_grade:
        if x["id"] not in seen and x not in out:
            out.append(x)
        if len(out) >= 6:
            break
    return out


def book_page(b, books, groups):
    bid, t = b["id"], b["title"]
    path = f"/books/{bid}/"
    nch = len(b.get("chapters", []))
    gs = [g for g in groups if b in g["books"]]
    grade = GRADES.get(b.get("grade"))
    intro = (b.get("intro") or "").strip()
    bits = [x for x in [b.get("author"), b.get("publisher")] if x]
    if intro:
        desc = f"{intro.replace(chr(10), ' ')[:90]} 《{t}》 독서 퀴즈 {b['count']}문제로 내용을 확인해 보세요."
    else:
        desc = (f"《{t}》{josa(t, '을를')} 읽고 내용을 얼마나 잘 이해했는지 독서 퀴즈 {b['count']}문제(챕터 {nch}개)로 확인해 보세요. "
                + (f"{' · '.join(bits)}. " if bits else "")
                + (f"{grade[1]} 추천. " if grade else "")
                + "독후활동 질문과 독서 기록도 함께 남길 수 있어요.")
    title = f"{t} 독서 퀴즈·독후활동 | 책자람"
    cover = f"/{b['cover']}" if b.get("cover") else ""
    img = f"{SITE}{cover}" if cover else f"{SITE}/og.jpg"
    writers, artists = people(b.get("author"))
    ld = {"@context": "https://schema.org", "@type": "Book", "name": t, "url": f"{SITE}{path}",
          "inLanguage": b.get("lang", "ko"), "image": img}
    if writers:
        ld["author"] = [{"@type": "Person", "name": n} for n in writers]
    if artists:
        ld["illustrator"] = [{"@type": "Person", "name": n} for n in artists]
    if b.get("publisher"):
        ld["publisher"] = {"@type": "Organization", "name": b["publisher"]}
    if b.get("isbn"):
        ld["isbn"] = b["isbn"]
    if intro:
        ld["description"] = intro
    if gs and gs[0]["kind"] == "series":
        ld["isPartOf"] = {"@type": "BookSeries", "name": gs[0]["name"], "url": f"{SITE}/series/{gs[0]['slug']}/"}
    cr_items = [("홈", "/"), ("도서목록", "/books/")]
    if grade:
        cr_items.append((grade[1], f"/grade/{grade[0]}/"))
    cr_items.append((t, None))
    cr, cr_ld = crumbs(*cr_items)

    dl = ""
    if b.get("author"): dl += f"<dt>지은이</dt><dd>{esc(b['author'])}</dd>"
    if b.get("publisher"): dl += f"<dt>출판사</dt><dd>{esc(b['publisher'])}</dd>"
    if b.get("isbn"): dl += f"<dt>ISBN</dt><dd>{esc(b['isbn'])}</dd>"
    if grade: dl += f'<dt>추천 학년</dt><dd><a href="/grade/{grade[0]}/">{grade[1]}</a> <small>(책자람 분류)</small></dd>'
    for g in gs:
        dl += f'<dt>{"시리즈" if g["kind"] == "series" else "분류"}</dt><dd><a href="/{g["kind"]}/{g["slug"]}/">{esc(g["name"])}</a></dd>'
    dl += f"<dt>독서 퀴즈</dt><dd>챕터 {nch}개 · {b['count']}문제 · 무료</dd>"

    chapters = "\n".join(f'<li><span class="no">{c["no"]}</span>{esc(ch_name(c))}<span class="n">{c["count"]}문제</span></li>'
                         for c in b.get("chapters", []))
    acts = activities(b)
    acts_html = "".join(f"<li>{esc(q)}</li>" for q in acts)
    same = ""
    for g in gs:
        others = [x for x in g["books"] if x["id"] != bid]
        if others:
            same += f'<h2>{esc(g["name"])}의 다른 책</h2>{grid(others[:12], show_author=False)}'
            if len(others) > 12:
                same += f'<p><a href="/{g["kind"]}/{g["slug"]}/">{esc(g["name"])} 전체 보기 ›</a></p>'
    rel = related(b, books, gs)
    guide_links = [("reading-activities", "초등 독후활동 아이디어")]
    if b.get("grade") == "g12":
        guide_links += [("grade1-reading", "초1 책읽기 가이드"), ("grade2-reading", "초2 책읽기 가이드")]
    else:
        guide_links += [("literacy", "초등 문해력 높이는 방법"), ("reading-comprehension", "초등 독해력 키우는 독서 퀴즈")]
    guide_links.append(("reading-log", "초등 독서 기록 쉽게 남기는 법"))

    body = f"""{cr}
<section class="sb">
  {f'<img class="cv" src="{esc(cover)}" alt="{esc(t)} 표지" width="200" height="267" fetchpriority="high">' if cover else ''}
  <div>
    <h1>{esc(t)}</h1>
    <p class="muted">독서 퀴즈 · 독후활동</p>
    <dl>{dl}</dl>
    <div class="acts"><a class="go" href="/#book/{esc(bid)}">▶ 독서 퀴즈 풀기</a>
    <button class="share" type="button" data-url="{SITE}{path}">공유하기</button></div>
  </div>
</section>
{f'<h2>책 소개</h2><p class="lead">{esc(intro)}</p>' if intro else ''}
<section class="sch">
  <h2>《{esc(t)}》 챕터별 독서 퀴즈</h2>
  <p>한 챕터를 읽을 때마다 그 챕터의 문제를 풀어 보세요. 책을 다 읽은 뒤에는 모든 챕터 문제를 섞어서 풀 수도 있어요.</p>
  <ol>
{chapters}
  </ol>
</section>
<section class="box">
  <h2>독서 퀴즈 이렇게 풀어요</h2>
  <ol class="links">
    <li>책을 읽고 <b>독서 퀴즈 풀기</b>를 눌러요. 가입하지 않아도 풀 수 있어요.</li>
    <li>읽은 챕터를 골라 4지선다 문제를 풀어요. 이야기의 흐름과 인물의 마음을 묻는 문제가 많아요.</li>
    <li>로그인하면 점수와 틀린 문제가 <a href="/guide/reading-log/">독서기록</a>과 내 책장에 남아요.</li>
  </ol>
</section>
{f'<section><h2>《{esc(t)}》 독후활동</h2><p>퀴즈로 내용을 확인했다면, 아래 질문 중 하나를 골라 이야기하거나 써 보세요.</p><ul class="links">{acts_html}</ul></section>' if acts else ''}
{same}
{f'<h2>함께 읽으면 좋은 책</h2>{grid(rel)}' if rel else ''}
<h2>더 알아보기</h2>
<ul class="chips">{''.join(f'<li><a href="/guide/{s}/">{esc(n)}</a></li>' for s, n in guide_links)}</ul>
{SHARE_JS}"""
    return page(path=path, title=title, desc=desc, body=body, og_type="book", image=img, ld=[ld, cr_ld], cur="/books/")


# ---------------------------------------------------------------- 목록 페이지들
def books_hub(books, groups, grades):
    srt = sorted(books, key=lambda x: x["title"])
    pages = [srt[i:i + PER_PAGE] for i in range(0, len(srt), PER_PAGE)] or [[]]
    out = []
    for n, chunk in enumerate(pages, 1):
        path = "/books/" if n == 1 else f"/books/page/{n}/"
        pager = "" if len(pages) == 1 else '<nav class="pager">' + "".join(
            (f'<b>{i}</b>' if i == n else f'<a href="{"/books/" if i == 1 else f"/books/page/{i}/"}">{i}</a>') for i in range(1, len(pages) + 1)) + "</nav>"
        cr, cr_ld = crumbs(("홈", "/"), ("도서목록", None if n == 1 else "/books/")) if n == 1 else crumbs(("홈", "/"), ("도서목록", "/books/"), (f"{n}쪽", None))
        head = ""
        if n == 1:
            head = f"""<h1>초등 독서 퀴즈 · 책 목록</h1>
<p class="lead">책자람에서 독서 퀴즈를 풀 수 있는 책 {len(books)}권이에요. 아이가 읽은 책을 찾아 챕터별 독해 문제를 무료로 풀어 보세요. 책마다 독후활동 질문도 함께 있어요.</p>
<h2>학년별로 찾기</h2><ul class="chips">{''.join(f'<li><a href="/grade/{v[0]}/">{v[1]} 독서 퀴즈 ({c}권)</a></li>' for v, c in grades)}</ul>
<h2>시리즈·주제별로 찾기</h2><ul class="chips">{''.join(f'<li><a href="/{g["kind"]}/{g["slug"]}/">{esc(g["name"])} ({len(g["books"])}권)</a></li>' for g in groups)}</ul>
<h2>전체 책 (가나다순)</h2>"""
        else:
            head = f"<h1>초등 독서 퀴즈 · 책 목록 {n}쪽</h1>"
        body = f"{cr}\n{head}{pager}{grid(chunk)}{pager}"
        t = "초등 독서 퀴즈 도서 목록 | 책자람" if n == 1 else f"초등 독서 퀴즈 도서 목록 {n}쪽 | 책자람"
        d = f"책자람에서 독서 퀴즈를 풀 수 있는 초등 도서 {len(books)}권 목록. 학년별·시리즈별로 책을 찾아 챕터별 독해 문제와 독후활동을 무료로 이용해 보세요."
        out.append((path, page(path=path, title=t, desc=d, body=body, ld=[cr_ld, item_list("책자람 독서 퀴즈 도서", path, chunk)], cur="/books/")))
    return out


GRADE_TEXT = {
 "1-2": ("초등 1~2학년은 그림책에서 글이 많은 동화로 넘어가는 시기예요. 짧은 챕터로 나뉜 책을 골라 한 챕터씩 읽고, 챕터마다 독서 퀴즈로 내용을 확인하면 끝까지 읽는 힘이 생겨요.",
         [("grade1-reading", "초1 책읽기 가이드"), ("grade2-reading", "초2 책읽기 가이드"), ("read-aloud", "초등 저학년 책 읽어 주기")]),
 "3-4": ("초등 3~4학년은 더 긴 창작동화와 명작, 지식책을 혼자 읽기 시작하는 시기예요. 인물의 마음과 사건의 원인을 묻는 독서 퀴즈로 이해를 확인하고, 독후활동으로 생각을 정리해 보세요.",
         [("literacy", "초등 문해력 높이는 방법"), ("reading-comprehension", "초등 독해력 키우는 독서 퀴즈"), ("reading-activities", "초등 독후활동 아이디어")]),
 "5-6": ("초등 5~6학년은 긴 글을 읽고 자기 생각을 정리하는 힘을 키우는 시기예요.",
         [("literacy", "초등 문해력 높이는 방법"), ("reading-activities", "초등 독후활동 아이디어")]),
}


def grade_page(code, gb, groups):
    slug, name, alias = GRADES[code]
    path = f"/grade/{slug}/"
    text, gl = GRADE_TEXT[slug]
    srt = sorted(gb, key=lambda x: x["title"])
    gg = [g for g in groups if any(x in gb for x in g["books"])]
    cr, cr_ld = crumbs(("홈", "/"), ("도서목록", "/books/"), (name, None))
    body = f"""{cr}
<h1>{name} 독서 퀴즈 · 추천 도서</h1>
<p class="lead">{text}</p>
<p>책자람에서 {name}({alias})에게 알맞다고 분류한 책 {len(gb)}권이에요. 책을 눌러 챕터별 독서 퀴즈와 독후활동 질문을 확인해 보세요.</p>
{f'<h2>{name}이 읽기 좋은 시리즈</h2><ul class="chips">' + ''.join(f'<li><a href="/{g["kind"]}/{g["slug"]}/">{esc(g["name"])}</a></li>' for g in gg) + '</ul>' if gg else ''}
<h2>{name} 독서 퀴즈 도서 ({len(gb)}권)</h2>
{grid(srt)}
<h2>함께 읽으면 좋은 안내</h2>
<ul class="chips">{''.join(f'<li><a href="/guide/{s}/">{esc(n)}</a></li>' for s, n in gl)}</ul>"""
    return path, page(path=path, title=f"{name} 독서 퀴즈·추천 도서 | 책자람",
                      desc=f"{name}({alias}) 아이가 읽기 좋은 책 {len(gb)}권의 무료 독서 퀴즈. 챕터별 독해 문제로 내용을 확인하고 독후활동과 독서 기록까지 이어 가 보세요.",
                      body=body, ld=[cr_ld, item_list(f"{name} 독서 퀴즈 도서", path, srt)], cur="/books/")


def group_page(g):
    path = f"/{g['kind']}/{g['slug']}/"
    bs = g["books"]
    cr, cr_ld = crumbs(("홈", "/"), ("도서목록", "/books/"), (g["name"], None))
    total = sum(b["count"] for b in bs)
    body = f"""{cr}
<h1>{esc(g['name'])} 독서 퀴즈</h1>
<p class="lead">{esc(g['intro'])}</p>
<p>책자람에는 {esc(g['name'])} {len(bs)}권의 독서 퀴즈가 모두 {total}문제 있어요. 한 권씩 읽을 때마다 챕터별 문제를 풀어 보세요.</p>
<section class="box"><h2>{'시리즈' if g['kind'] == 'series' else '이 책들'} 독후활동 한 가지</h2><p>{esc(g['tip'])}</p></section>
<h2>{esc(g['name'])} 책 목록 ({len(bs)}권)</h2>
{grid(bs)}
<h2>더 알아보기</h2>
<ul class="chips"><li><a href="/books/">전체 도서목록</a></li><li><a href="/guide/reading-activities/">초등 독후활동 아이디어</a></li><li><a href="/guide/reading-habit/">초등 독서 습관 기르는 법</a></li></ul>"""
    ld = item_list(f"{g['name']} 독서 퀴즈", path, bs)
    return path, page(path=path, title=f"{g['name']} 독서 퀴즈·독후활동 | 책자람",
                      desc=f"{g['name']} {len(bs)}권의 무료 독서 퀴즈 {total}문제. 권별 챕터 독해 문제와 독후활동으로 시리즈를 끝까지 즐겁게 읽어 보세요.",
                      body=body, ld=[cr_ld, ld], cur="/books/")


def pick_books(g, books, groups):
    sel = g.get("books", "mix")
    if sel in ("g12", "g34"):
        pool = [b for b in books if b.get("grade") == sel]
    elif sel == "series":  # 시리즈 첫 권
        pool = [min(x["books"], key=lambda b: (series_no(b["title"]), b["title"])) for x in groups if x["kind"] == "series"]
    else:
        pool = list(books)
    return sorted(pool, key=lambda b: h(g["slug"] + b["id"]))[:8]


def guide_page(g, books, groups):
    path = f"/guide/{g['slug']}/"
    cr, cr_ld = crumbs(("홈", "/"), ("독서 안내", "/guide/"), (g["title"], None))
    org = {"@type": "Organization", "name": "책자람 (BROWN CRAB)", "url": f"{SITE}/"}
    art = {"@context": "https://schema.org", "@type": "Article", "headline": g["h1"], "description": g["desc"],
           "inLanguage": "ko", "url": f"{SITE}{path}", "mainEntityOfPage": f"{SITE}{path}", "image": f"{SITE}/og.jpg",
           "datePublished": g["published"], "dateModified": g["updated"], "author": org, "publisher": org}
    faq = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in g["faq"]]}
    secs = "\n".join(f"<h2>{esc(hd)}</h2><p>{esc(t)}</p>" for hd, t in g["sections"])
    faqs = "\n".join(f"<h3>{esc(q)}</h3><p>{esc(a)}</p>" for q, a in g["faq"])
    others = "".join(f'<li><a href="/guide/{o["slug"]}/">{esc(o["title"])}</a></li>' for o in GUIDES if o is not g)
    picks = pick_books(g, books, groups)
    body = f"""{cr}
<article class="gd">
<h1>{esc(g['h1'])}</h1>
<p class="lead">{esc(g['desc'])}</p>
{secs}
<p><a class="go" href="/books/">▶ 무료 독서 퀴즈 책 찾기</a></p>
<h2>자주 묻는 질문</h2>
{faqs}
<p class="small muted">게시 {g['published']} · 수정 {g['updated']} · 책자람</p>
</article>
<h2>이 글과 함께 볼 만한 독서 퀴즈</h2>
{grid(picks)}
<p><a href="/books/">전체 도서목록 보기 ›</a></p>
<h2>다른 독서 안내</h2>
<ul class="links">{others}</ul>
<button class="share" type="button" data-url="{SITE}{path}">이 글 공유하기</button>
{SHARE_JS}"""
    return path, page(path=path, title=f"{g['title']} | 책자람", desc=g["desc"], body=body, og_type="article",
                      ld=[art, faq, cr_ld], cur="/guide/")


def guide_hub():
    path = "/guide/"
    cr, cr_ld = crumbs(("홈", "/"), ("독서 안내", None))
    items = "".join(f'<li><h2><a href="/guide/{g["slug"]}/">{esc(g["title"])}</a></h2><p>{esc(g["desc"])}</p></li>' for g in GUIDES)
    body = f"""{cr}
<h1>초등 독서 안내</h1>
<p class="lead">초등 독서 습관, 독서 기록, 독해력·문해력, 독후활동까지 집과 교실에서 바로 해 볼 수 있는 방법을 모았어요.</p>
<ul style="list-style:none;padding:0">{items}</ul>"""
    return path, page(path=path, title="초등 독서 안내 · 독서 습관·독후활동·문해력 | 책자람",
                      desc="초등 독서 습관 기르기, 독서 기록 남기기, 독해력과 문해력 키우기, 독후활동 아이디어 등 학부모와 선생님을 위한 초등 독서 안내 모음.",
                      body=body, ld=[cr_ld], cur="/guide/")


def not_found():
    body = """<h1>페이지를 찾을 수 없어요</h1>
<p class="lead">주소가 바뀌었거나 더 이상 없는 페이지예요.</p>
<p><a class="go" href="/books/">독서 퀴즈 책 찾기</a></p>
<ul class="chips"><li><a href="/">책자람 홈</a></li><li><a href="/guide/">독서 안내</a></li></ul>"""
    return page(path="/404.html", title="페이지를 찾을 수 없어요 | 책자람", desc="요청한 페이지가 없어요.", body=body,
                robots="noindex,follow")


# ---------------------------------------------------------------- 첫 화면·사이트맵·피드
def home_block(books, groups, grades):
    newest = sorted(books, key=lambda b: -b.get("createdAt", 0))[:24]
    guides = "\n".join(f'<li><a href="/guide/{g["slug"]}/">{esc(g["title"])}</a></li>' for g in GUIDES)
    items = "\n".join(f'<li><a href="/books/{esc(b["id"])}/">{esc(b["title"])} 독서 퀴즈</a> — {b["count"]}문제</li>' for b in newest)
    return f"""<!--SEO-HOME-START--><section class="seo-home">
<p class="loading">불러오는 중…</p>
<h1>책자람 · 초등 독서 퀴즈와 독서 기록</h1>
<p>책자람은 초등학생을 위한 무료 어린이 독서 퀴즈·독서 기록 사이트예요. 책을 읽고 챕터별 4지선다 독해 문제를 풀며 내용을 잘 이해했는지 확인하고, 책마다 있는 독후활동 질문으로 생각을 넓혀 보세요. 로그인하면 푼 책과 점수가 내 책장과 독서기록에 차곡차곡 쌓여요.</p>
<h2>독서 퀴즈 책 찾기 ({len(books)}권)</h2>
<ul>
<li><a href="/books/">전체 도서목록</a></li>
{''.join(f'<li><a href="/grade/{v[0]}/">{v[1]} 독서 퀴즈</a></li>' for v, c in grades)}
{''.join(f'<li><a href="/{g["kind"]}/{g["slug"]}/">{esc(g["name"])}</a></li>' for g in groups)}
</ul>
<h2>독서 안내</h2>
<ul>
<li><a href="/guide/">독서 안내 전체</a></li>
{guides}
</ul>
<h2>새로 들어온 독서 퀴즈</h2>
<ul>
{items}
</ul>
</section><!--SEO-HOME-END-->"""


def llms_txt(books, groups):
    lines = ["# 책자람 (book.brown-crab.com)", "",
             "> 책자람은 초등학생을 위한 무료 독서 퀴즈·독서 기록 사이트입니다. 아이가 읽은 책의 챕터별 4지선다 독해 문제를 풀어 내용 이해를 확인하고, 책마다 독후활동 질문을 제공하며, 로그인하면 푼 책과 점수가 '내 책장'과 '독서기록'에 남습니다. 운영: BROWN CRAB.", "",
             "## 주요 페이지", f"- [전체 도서목록]({SITE}/books/)", f"- [독서 안내]({SITE}/guide/)"]
    lines += [f"- [{v[1]} 독서 퀴즈]({SITE}/grade/{v[0]}/)" for k, v in GRADES.items() if any(b.get("grade") == k for b in books)]
    lines += ["", "## 시리즈·주제"] + [f"- [{g['name']}]({SITE}/{g['kind']}/{g['slug']}/): {len(g['books'])}권" for g in groups]
    lines += ["", "## 안내 글"] + [f"- [{g['title']}]({SITE}/guide/{g['slug']}/): {g['desc']}" for g in GUIDES]
    lines += ["", "## 독서 퀴즈가 있는 책"]
    lines += [f"- [{b['title']}]({SITE}/books/{b['id']}/)" + (f" — {b.get('author')}" if b.get('author') else "") + f", {b['count']}문제"
              for b in sorted(books, key=lambda x: x["title"])]
    return "\n".join(lines) + "\n"


def rss(books):
    def rfc(d):
        return datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=timezone.utc).strftime("%a, %d %b %Y 00:00:00 +0000") if isinstance(d, str) \
            else datetime.fromtimestamp(d / 1000, timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")
    items = [(g["title"], f"{SITE}/guide/{g['slug']}/", g["desc"], rfc(g["updated"]), g["updated"]) for g in GUIDES]
    for b in sorted(books, key=lambda b: -b.get("createdAt", 0))[:30]:
        items.append((f"{b['title']} 독서 퀴즈", f"{SITE}/books/{b['id']}/",
                      f"《{b['title']}》 챕터별 독서 퀴즈 {b['count']}문제와 독후활동 질문이 올라왔어요.", rfc(b.get("createdAt", 0)), day(b.get("createdAt"))))
    items.sort(key=lambda x: x[4], reverse=True)
    body = "".join(f"<item><title>{esc(t)}</title><link>{u}</link><guid>{u}</guid><description>{esc(d)}</description><pubDate>{p}</pubDate></item>\n"
                   for t, u, d, p, _ in items)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n<title>책자람 · 초등 독서 퀴즈 새 소식</title>\n'
            f"<link>{SITE}/</link>\n<description>책자람에 새로 올라온 독서 퀴즈와 초등 독서 안내 글</description>\n<language>ko</language>\n{body}</channel></rss>\n")


def write_sitemaps(urls):
    for f in ROOT.glob("sitemap-*.xml"):
        f.unlink()
    def urlset(chunk):
        return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                + "".join(f"  <url><loc>{u}</loc><lastmod>{m}</lastmod></url>\n" for u, m in chunk) + "</urlset>\n")
    if len(urls) <= SITEMAP_MAX:
        (ROOT / "sitemap.xml").write_text(urlset(urls), encoding="utf-8")
        return
    parts = [urls[i:i + SITEMAP_MAX] for i in range(0, len(urls), SITEMAP_MAX)]
    idx = []
    for n, chunk in enumerate(parts, 1):
        (ROOT / f"sitemap-{n}.xml").write_text(urlset(chunk), encoding="utf-8")
        idx.append((f"{SITE}/sitemap-{n}.xml", max(m for _, m in chunk)))
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <sitemap><loc>{u}</loc><lastmod>{m}</lastmod></sitemap>\n" for u, m in idx) + "</sitemapindex>\n", encoding="utf-8")


def check(books):
    """SEO 필수 정보 점검 — 문제가 있으면 경고만 출력(빌드는 계속)."""
    warn = []
    for b in books:
        if not b.get("cover") or not (ROOT / b["cover"]).exists():
            warn.append(f"표지 없음: {b['title']}")
        if not b.get("chapters"):
            warn.append(f"챕터 없음: {b['title']}")
    for t, n in Counter(b["title"].strip() for b in books).items():
        if n > 1:
            warn.append(f"같은 제목 {n}권(중복 페이지): {t}")
    no_intro = sum(1 for b in books if not (b.get("intro") or "").strip())
    for w in warn:
        print("  ⚠", w)
    print(f"  ℹ 책 소개(intro) 없는 책 {no_intro}/{len(books)}권 — 도서DB에서 채우면 책 페이지에 자동으로 보여요")


def write(path, text):
    f = ROOT / path.lstrip("/") / "index.html" if path.endswith("/") else ROOT / path.lstrip("/")
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(text, encoding="utf-8")


def main():
    books = json.loads((ROOT / "data" / "books.json").read_text(encoding="utf-8"))["books"]
    groups = []
    for g in GROUPS:
        bs = sorted((b for b in books if g["match"](b)), key=lambda b: (series_no(b["title"]), b["title"]))
        if len(bs) >= MIN_BOOKS:
            groups.append({**g, "books": bs})
    grades = [(GRADES[k], sum(1 for b in books if b.get("grade") == k)) for k in GRADES]
    grades = [(v, c) for v, c in grades if c >= MIN_BOOKS]

    newest = max([b.get("updatedAt", 0) for b in books] or [0])
    urls = [(f"{SITE}/", day(newest))]

    # 책 페이지 (없어진 책 폴더는 지운다; books/page/ 는 목록용)
    out = ROOT / "books"
    live = {b["id"] for b in books}
    for b in books:
        write(f"/books/{b['id']}/", book_page(b, books, groups))
        urls.append((f"{SITE}/books/{b['id']}/", day(b.get("updatedAt"))))
    for d in out.iterdir():
        if d.is_dir() and d.name not in live:
            shutil.rmtree(d)
    for p, text in books_hub(books, groups, grades):
        write(p, text)
        urls.append((f"{SITE}{p}", day(newest)))

    # 학년·시리즈·주제 (조건이 안 되면 예전 폴더를 지운다)
    for top in ("grade", "series", "theme"):
        shutil.rmtree(ROOT / top, ignore_errors=True)
    for k, v in GRADES.items():
        gb = [b for b in books if b.get("grade") == k]
        if len(gb) >= MIN_BOOKS:
            p, text = grade_page(k, gb, groups)
            write(p, text)
            urls.append((f"{SITE}{p}", day(max(b.get("updatedAt", 0) for b in gb))))
    for g in groups:
        p, text = group_page(g)
        write(p, text)
        urls.append((f"{SITE}{p}", day(max(b.get("updatedAt", 0) for b in g["books"]))))

    # 안내 글
    p, text = guide_hub()
    write(p, text)
    urls.append((f"{SITE}{p}", max(g["updated"] for g in GUIDES)))
    for g in GUIDES:
        p, text = guide_page(g, books, groups)
        write(p, text)
        urls.append((f"{SITE}{p}", g["updated"]))

    (ROOT / "404.html").write_text(not_found(), encoding="utf-8")
    (ROOT / "llms.txt").write_text(llms_txt(books, groups), encoding="utf-8")
    (ROOT / "feed.xml").write_text(rss(books), encoding="utf-8")
    write_sitemaps(urls)

    ip = ROOT / "index.html"
    s = ip.read_text(encoding="utf-8")
    ip.write_text(re.sub(r"<!--SEO-HOME-START-->.*?<!--SEO-HOME-END-->", lambda m: home_block(books, groups, grades), s, flags=re.S),
                  encoding="utf-8")
    print(f"검색용 파일: 책 페이지 {len(books)}개, 시리즈·주제 {len(groups)}개, 학년 {len(grades)}개, 안내 {len(GUIDES)}개, sitemap 주소 {len(urls)}개")
    check(books)


if __name__ == "__main__":
    main()
