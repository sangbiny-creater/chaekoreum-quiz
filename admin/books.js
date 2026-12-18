// 백오피스 '도서' 탭: 사이트에 공개된 책의 정보·챕터 이름·문제를 손으로 고친다.
//  저장하면 Firestore site_books/{id} · site/index 에 쓰고(사이트가 바로 이걸 씀), edits 에 변경 기록을 남긴다.
//  도서DB(claude.ai 아티팩트)는 밖에서 쓸 수 없어서, Claude가 '동기화' 화면의 기록을 읽어 도서DB에 옮긴 뒤 '반영 완료'를 누른다.
//  책 본문은 공개 데이터와 따로, 관리자만 읽는 book_text/{id}(+parts)에 둔다. 도서DB '백오피스용 본문 내려받기' 파일을 '본문 올리기'로 넣는다.
import * as F from "../fb.js?v=20261204c";
const { fs } = F;

const LANGS = { ko: "한글", en: "영어" };
const GRADES = { pre: "예비초", g12: "초1~2", g34: "초3~4", g56: "초5~6" };
const LV = { 1: "하", 2: "중", 3: "상" };
const NUM = ["①", "②", "③", "④"];
const META_KEYS = ["title", "author", "publisher", "lang", "grade", "level", "curr", "hidden"];
// 읽기 단계: 비워 두면 사이트가 쪽수로 정해요(60쪽까지 1단계, 100쪽까지 2단계, 140쪽까지 3단계, 그 위 4단계)
const LEVELS = { "": "쪽수로 자동", 1: "1단계", 2: "2단계", 3: "3단계", 4: "4단계" };
const B = { list: null, sel: null, base: null, work: null, q: "", pending: null, openQ: null, texts: null, view: "quiz", text: null };

let h, toast, fmt, app;
export function initBooks(ctx) { ({ h, toast, fmt, app } = ctx); }

const clone = (o) => JSON.parse(JSON.stringify(o));
const rid = () => "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const ms = (t) => (typeof t === "number" ? t : t && t.toMillis ? t.toMillis() : 0);

// data/covers.json: Claude가 YES24 미리보기 표지로 바꾼 책 기록. 없는 책은 '책표지 확인 필요'
const coverOk = (id) => !!(B.covers || {})[id];

/* ---------- 불러오기: 정적 데이터(사이트) + 백오피스에서 고친 것(Firestore) 가운데 새것 ---------- */
async function getJSON(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(url); return r.json(); }
async function liveIndex() { const s = await fs.getDoc(fs.doc(F.db, "site", "index")); return s.exists() ? s.data().books || {} : {}; }
async function loadList() {
  const [stat, live, covers] = await Promise.all([getJSON("../data/books.json").then((d) => d.books || []), liveIndex(), getJSON("../data/covers.json").catch(() => ({}))]);
  B.covers = covers.books || {};
  const map = new Map(stat.map((b) => [b.id, { ...b, hidden: false }]));
  for (const [id, o] of Object.entries(live)) {
    const s = map.get(id);
    if (!s) { map.set(id, { id, ...o }); continue; }
    if ((o.updatedAt || 0) > (s.updatedAt || 0)) map.set(id, { ...s, ...o });
  }
  B.list = [...map.values()].sort((a, b) => (a.title || "").localeCompare(b.title || "", "ko"));
}
async function loadBook(id) {
  const [stat, liveSnap] = await Promise.all([getJSON(`../data/books/${encodeURIComponent(id)}.json`).catch(() => null), fs.getDoc(fs.doc(F.db, "site_books", id))]);
  const live = liveSnap.exists() ? liveSnap.data() : null;
  const pick = live && (!stat || (live.updatedAt || 0) > (stat.updatedAt || 0)) ? live : stat;
  if (!pick) throw new Error("책 데이터를 찾지 못했어요");
  const b = clone(pick);
  b.hidden = !!b.hidden;
  b.level = b.level ? String(b.level) : "";
  b.curr = (Array.isArray(b.curr) ? b.curr : String(b.curr || "").split(",")).map((x) => String(x).trim()).filter(Boolean).join(", ");
  b.questions = (b.questions || []).slice().sort((x, y) => x.chapter - y.chapter || x.no - y.no);
  b.chapters = (b.chapters || []).slice().sort((x, y) => x.no - y.no);
  return b;
}
async function loadTexts() {
  const qs = await fs.getDocs(fs.collection(F.db, "book_text"));
  B.texts = Object.fromEntries(qs.docs.map((d) => [d.id, d.data()]));
}
async function loadPending() {
  const qs = await fs.getDocs(fs.query(fs.collection(F.db, "edits"), fs.where("synced", "==", false), fs.limit(500)));
  B.pending = qs.docs.map((d) => ({ _id: d.id, ...d.data() })).sort((a, b) => ms(a.at) - ms(b.at));
}

/* ---------- 목록 ---------- */
export async function booksView(reload) {
  if (!B.list || reload) {
    app.replaceChildren(h("p", { class: "muted center" }, "책 목록을 불러오는 중…"));
    try { await Promise.all([loadList(), loadPending(), loadTexts().catch(() => { B.texts = {}; })]); } catch (e) { return app.replaceChildren(h("p", { class: "center", style: "color:var(--bad)" }, F.errText(e))); }
  }
  if (B.sel) return bookEditor();
  const q = B.q.trim().toLowerCase();
  const list = B.list.filter((b) => !q || `${b.title} ${b.author || ""} ${b.publisher || ""}`.toLowerCase().includes(q));
  const byBook = {}; (B.pending || []).forEach((e) => { byBook[e.bookId] = (byBook[e.bookId] || 0) + 1; });
  app.replaceChildren(
    syncCard(), textCard(),
    h("div", { class: "card" },
      h("div", { class: "bar" },
        h("input", { type: "search", placeholder: "책 제목·지은이·출판사 검색", value: B.q, oninput: (e) => { B.q = e.target.value; clearTimeout(B.qt); B.qt = setTimeout(() => { booksView(); const i = app.querySelector(".card .bar input[type=search]"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); } }),
        h("button", { class: "btn", type: "button", onclick: () => booksView(true) }, "새로고침")),
      h("p", { class: "small muted" }, `사이트에 올라간 책 ${list.length}권 · 책표지 확인 필요 ${list.filter((b) => !coverOk(b.id)).length}권 · 새 책 등록, 사진 올리기, Claude로 문제 만들기는 도서DB에서 해요.`),
      h("div", { class: "tbl-wrap" }, h("table", null,
        h("thead", null, h("tr", null, ["도서명", "지은이", "학년", "문제", "본문", "상태", "마지막 수정"].map((t) => h("th", null, t)))),
        h("tbody", null, list.map((b) => h("tr", { onclick: () => openBook(b.id) },
          h("td", null, b.title, coverOk(b.id) ? null : h("span", { class: "pill warn", style: "margin-left:6px" }, "책표지 확인 필요"), byBook[b.id] ? h("span", { class: "pill bad", style: "margin-left:6px" }, `도서DB 반영 대기 ${byBook[b.id]}`) : null),
          h("td", { class: "small" }, b.author || "—"),
          h("td", null, GRADES[b.grade] || "—"),
          h("td", null, b.count != null ? b.count : "—"),
          h("td", { class: "small" }, B.texts && B.texts[b.id] ? `${B.texts[b.id].pageCount}쪽` : "—"),
          h("td", null, b.hidden ? h("span", { class: "pill bad" }, "숨김") : h("span", { class: "pill" }, "공개")),
          h("td", { class: "small" }, fmt(b.updatedAt))))))))
  );
}

/* ---------- 도서DB 동기화 (Claude가 읽는 곳) ---------- */
function syncCard() {
  const P = B.pending || [];
  const box = h("div", { class: "card", id: "sync" },
    h("div", { class: "lg-head" }, h("h2", null, "도서 → 도서DB 동기화"),
      P.length ? h("span", { class: "pill bad" }, `반영 대기 ${P.length}건`) : h("span", { class: "pill" }, "기다리는 변경 없음")),
    h("p", { class: "small muted", style: "margin:0" }, "여기서 고친 내용은 책자람 사이트에 바로 보여요. 도서DB에는 Claude에게 ‘백오피스 수정 반영해 줘’라고 하면 옮겨지고, 옮긴 뒤 아래 ‘반영 완료로 표시’를 눌러요."));
  if (!P.length) return box;
  box.append(
    h("ul", { class: "hist" }, P.map((e) => h("li", null, h("b", null, e.title || e.bookId), h("span", null, describe(e)), h("span", { class: "when", style: "margin-left:auto" }, `${fmt(e.at)} · ${e.by || ""}`)))),
    h("details", { style: "margin-top:10px" }, h("summary", { class: "small" }, "Claude용 변경 기록 (JSON)"),
      h("pre", { class: "view", id: "sync-json" }, JSON.stringify(P.map(({ _id, ...e }) => ({ editId: _id, ...e })), null, 1))),
    h("div", { class: "bar", style: "margin-top:10px" },
      h("button", { class: "btn", type: "button", id: "sync-done", onclick: async (ev) => {
        if (!confirm(`도서DB에 옮긴 변경 ${P.length}건을 반영 완료로 표시할까요?`)) return;
        ev.currentTarget.disabled = true;
        try {
          for (let i = 0; i < P.length; i += 400) {
            const b = fs.writeBatch(F.db);
            P.slice(i, i + 400).forEach((e) => b.update(fs.doc(F.db, "edits", e._id), { synced: true, syncedAt: Date.now(), syncedBy: F.auth.currentUser.email }));
            await b.commit();
          }
          toast("반영 완료로 표시했어요"); await loadPending(); booksView();
        } catch (x) { toast(F.errText(x)); ev.currentTarget.disabled = false; }
      } }, "도서DB에 반영 완료로 표시")));
  return box;
}
/* ---------- 본문 올리기 (도서DB '백오피스용 본문 내려받기' 파일) ---------- */
const PART_BYTES = 600 * 1024; // 문서 하나 1MB 제한보다 넉넉히 작게
function textCard() {
  const n = Object.keys(B.texts || {}).length;
  const last = Math.max(0, ...Object.values(B.texts || {}).map((t) => t.updatedAt || 0));
  const input = h("input", { type: "file", accept: ".json,application/json", style: "display:none", onchange: (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) uploadTexts(f, msg); } });
  const msg = h("span", { class: "small muted" }, n ? `본문이 있는 책 ${n}권 · 마지막으로 올린 때 ${fmt(last)}` : "아직 올린 본문이 없어요");
  return h("div", { class: "card" },
    h("div", { class: "lg-head" }, h("h2", null, "책 본문 (관리자만 보기)"),
      h("button", { class: "btn", type: "button", onclick: () => input.click() }, "본문 올리기"), input),
    h("p", { class: "small muted", style: "margin:0 0 6px" }, "도서DB 목록 화면의 ‘관리 도구 → 백오피스용 본문 내려받기’로 받은 파일을 넣어요. 같은 책은 새 본문으로 바뀌어요. 본문은 관리자만 읽을 수 있고 책자람 사이트에는 나오지 않아요."),
    msg);
}
async function uploadTexts(file, msg) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast("JSON 파일을 읽지 못했어요"); }
  if (!data || data.kind !== "chaekoreum-text" || !data.books) return toast("도서DB에서 내려받은 본문 파일이 아니에요");
  const ids = Object.keys(data.books);
  if (!confirm(`${ids.length}권의 본문을 올릴까요? 이미 있는 책은 새 본문으로 바뀌어요.`)) return;
  const enc = new TextEncoder();
  let done = 0;
  try {
    for (const id of ids) {
      const bk = data.books[id], pages = (bk.pages || []).slice().sort((a, b) => a.o - b.o);
      const parts = []; let cur = [], size = 0;
      for (const p of pages) {
        const sz = enc.encode(JSON.stringify(p)).length;
        if (cur.length && size + sz > PART_BYTES) { parts.push(cur); cur = []; size = 0; }
        cur.push(p); size += sz;
      }
      if (cur.length || !parts.length) parts.push(cur);
      const old = (B.texts && B.texts[id] && B.texts[id].parts) || 0;
      const chars = pages.reduce((s, p) => s + (p.text || "").replace(/\s/g, "").length, 0);
      const meta = { title: bk.title || "", chapters: bk.chapters || [], pageCount: pages.length, chars, parts: parts.length, exportedAt: data.exportedAt || null, updatedAt: Date.now(), by: F.auth.currentUser.email };
      const b = fs.writeBatch(F.db);
      parts.forEach((pg, k) => b.set(fs.doc(F.db, "book_text", id, "parts", String(k).padStart(3, "0")), { pages: pg }));
      for (let k = parts.length; k < old; k++) b.delete(fs.doc(F.db, "book_text", id, "parts", String(k).padStart(3, "0")));
      b.set(fs.doc(F.db, "book_text", id), meta);
      await b.commit();
      (B.texts = B.texts || {})[id] = meta;
      done++; msg.textContent = `올리는 중 ${done}/${ids.length} · ${bk.title}`;
    }
    toast(`${done}권의 본문을 올렸어요`); booksView();
  } catch (e) { toast(`${done}권까지 올리고 멈췄어요: ${F.errText(e)}`); booksView(); }
}
async function loadText(id) {
  const meta = B.texts && B.texts[id];
  if (!meta) return null;
  const qs = await fs.getDocs(fs.collection(F.db, "book_text", id, "parts"));
  const pages = qs.docs.sort((a, b) => a.id.localeCompare(b.id)).flatMap((d) => d.data().pages || []).sort((a, b) => a.o - b.o);
  return { ...meta, pages };
}
function textView() {
  const T = B.text, wrap = h("div", { class: "card bt" });
  if (T === "loading") { wrap.append(h("p", { class: "muted center" }, "본문을 불러오는 중…")); return wrap; }
  if (!T) { wrap.append(h("p", { class: "muted center" }, "아직 이 책의 본문을 올리지 않았어요. 도서 목록 위 ‘본문 올리기’로 넣어 주세요.")); return wrap; }
  const chs = (T.chapters || []).slice().sort((a, b) => a.start - b.start);
  const chAt = new Map(chs.map((c, i) => [c.start, `${i + 1}. ${c.title}`]));
  const find = h("input", { type: "search", placeholder: "본문에서 찾기", oninput: (e) => {
    const q = e.target.value.trim(); let first = null, n = 0;
    body.querySelectorAll(".bt-pg").forEach((el) => { const hit = q && el.dataset.t.includes(q); el.classList.toggle("hit", !!hit); if (hit) { n++; if (!first) first = el; } });
    cnt.textContent = q ? `${n}쪽` : ""; if (first) first.scrollIntoView({ block: "center" });
  } });
  const cnt = h("span", { class: "small muted" });
  const body = h("div", { class: "bt-body" }, T.pages.map((p) => [
    chAt.has(p.o) ? h("h3", { class: "bt-ch" }, chAt.get(p.o)) : null,
    h("div", { class: "bt-pg", "data-t": p.text || "" },
      h("div", { class: "bt-no" }, p.page ? `${p.page}쪽` : `(${p.o})`, p.heading ? ` · ${p.heading}` : ""),
      p.text ? h("div", { class: "bt-tx" }, p.text) : h("div", { class: "bt-tx muted" }, "(그림만 있는 쪽)"))]));
  wrap.append(
    h("div", { class: "lg-head" }, h("h2", null, "본문"), h("span", { class: "small muted" }, `${T.pageCount}쪽 · 글자 ${T.chars.toLocaleString()}자 · ${fmt(T.updatedAt)} 올림`)),
    h("div", { class: "bar" }, find, cnt),
    body);
  return wrap;
}
function describe(e) {
  const qn = (q) => (q ? `${q.chapter}-${q.no}` : "");
  switch (e.kind) {
    case "book": return `책 정보 수정 (${Object.keys(e.after || {}).map((k) => ({ title: "도서명", author: "지은이", publisher: "출판사", lang: "언어", grade: "학년", level: "읽기 단계", curr: "교과 연계", hidden: "공개 여부" }[k] || k)).join(", ")})`;
    case "chapter": return `${e.after.no}장 이름: ${e.before.title} → ${e.after.title}`;
    case "q-edit": return `문제 ${qn(e.after)} 수정`;
    case "q-add": return `문제 ${qn(e.after)} 추가`;
    case "q-del": return `문제 ${qn(e.before)} 삭제`;
    default: return e.kind;
  }
}

/* ---------- 책 한 권 고치기 ---------- */
async function openBook(id) {
  B.sel = id; B.openQ = null; B.view = "quiz"; B.text = null;
  app.replaceChildren(h("p", { class: "muted center" }, "책을 불러오는 중…"));
  try { B.base = await loadBook(id); B.work = clone(B.base); } catch (e) { B.sel = null; toast(F.errText(e)); return booksView(); }
  bookEditor();
}
function dirty() { return JSON.stringify(B.base) !== JSON.stringify(B.work); }
function back() {
  if (dirty() && !confirm("저장하지 않은 수정이 있어요. 버리고 목록으로 갈까요?")) return;
  B.sel = null; B.base = B.work = null; booksView();
}
function bookEditor() {
  const W = B.work;
  const sel = (val, opts, on) => h("select", { onchange: (e) => on(e.target.value) }, Object.entries(opts).map(([v, l]) => h("option", { value: v, selected: v === val }, l)));
  const inp = (key, ph) => h("input", { type: "text", value: W[key] || "", placeholder: ph || "", oninput: (e) => { W[key] = e.target.value; mark(); } });
  const mkSave = () => { const b = h("button", { class: "btn primary", type: "button" }, "저장"); b.addEventListener("click", () => save(b)); return b; };
  const state = h("span", { class: "small muted" });
  function mark() { state.textContent = dirty() ? "저장하지 않은 수정이 있어요" : ""; }
  const cv = (B.covers || {})[B.sel];
  const cover = h("div", { class: "bk-cover-box" },
    W.cover ? h("img", { src: "../" + W.cover, alt: "", class: "bk-cover" }) : null,
    cv ? h("p", { class: "small muted" }, `표지: YES24 ${cv.kind === "goods" ? "상품 이미지" : "미리보기"} (${cv.at || ""})`) : h("p", null, h("span", { class: "pill warn" }, "책표지 확인 필요")));
  const seg = h("div", { class: "seg" }, [["quiz", "문제"], ["text", "본문"]].map(([v, l]) => h("button", { type: "button", "aria-pressed": String(B.view === v), onclick: async () => {
    if (B.view === v) return;
    B.view = v; bookEditor();
    if (v === "text" && (B.text === null)) { B.text = "loading"; bookEditor(); try { B.text = await loadText(B.sel); } catch (e) { B.text = null; toast(F.errText(e)); } if (B.view === "text") bookEditor(); }
  } }, l)));
  if (B.view === "text") {
    app.replaceChildren(h("div", { class: "bar" }, h("button", { class: "btn", type: "button", onclick: back }, "← 책 목록"), h("b", null, W.title), h("span", { style: "flex:1" }), seg), textView());
    return;
  }
  app.replaceChildren(
    h("div", { class: "bar" }, h("button", { class: "btn", type: "button", onclick: back }, "← 책 목록"), h("span", { style: "flex:1" }), seg, state, mkSave()),
    h("div", { class: "card" },
      h("div", { class: "bk-head" }, cover,
        h("div", { style: "flex:1;min-width:0" },
          h("h2", null, "책 정보"),
          h("label", { class: "f" }, "도서명", inp("title")),
          h("div", { class: "bk-grid" },
            h("label", { class: "f" }, "지은이", inp("author", "예: 고정욱 글, 이예숙 그림")),
            h("label", { class: "f" }, "출판사", inp("publisher")),
            h("label", { class: "f" }, "언어", sel(W.lang, LANGS, (v) => { W.lang = v; mark(); })),
            h("label", { class: "f" }, "학년", sel(W.grade, GRADES, (v) => { W.grade = v; mark(); })),
            h("label", { class: "f" }, "읽기 단계", sel(W.level, LEVELS, (v) => { W.level = v; mark(); })),
            h("label", { class: "f" }, "교과 연계", inp("curr", "예: 2-1 국어 수록, 3-1 사회 연계"))),
          h("p", { class: "small muted" }, "교과 연계는 교과서에 실렸거나 연계 도서로 올라 있는 것만 쉼표로 적어요. 적힌 책은 도서목록 '교과서 수록·연계'에 모여요."),
          h("label", { class: "chk" }, h("input", { type: "checkbox", checked: W.hidden, onchange: (e) => { W.hidden = e.target.checked; mark(); } }), "사이트에서 숨기기 (아이들 목록에 안 보여요)"),
          h("p", { class: "small muted" }, "표지 바꾸기, 본문·챕터 범위 바꾸기, Claude로 새 문제 만들기는 도서DB에서 해요.")))),
    ...W.chapters.map((c) => chapterCard(c, mark)),
    h("div", { class: "bar" }, h("span", { style: "flex:1" }), mkSave()));
  mark();
  // 고치려고 연 문제(새로 추가한 문제 포함)가 화면 가운데 오게
  const open = app.querySelector(".qc.open"); if (open) open.scrollIntoView({ block: "center" });
}
function chapterCard(c, mark) {
  const W = B.work;
  const qs = W.questions.filter((q) => q.chapter === c.no);
  const lv = [1, 2, 3].map((d) => `${LV[d]} ${qs.filter((q) => q.d === d).length}`).join(" · ");
  return h("section", { class: "card" },
    h("div", { class: "lg-head" },
      h("span", { class: "pill" }, `${c.no}장`),
      h("input", { type: "text", class: "ch-title", value: c.title, "aria-label": `${c.no}장 이름`, oninput: (e) => { c.title = e.target.value; mark(); } }),
      h("span", { class: "small muted" }, `${qs.length}문제 · ${lv}`)),
    qs.map((q) => qCard(q, mark)),
    h("button", { class: "btn", type: "button", onclick: () => {
      const nq = { id: rid(), chapter: c.no, no: qs.length + 1, question: "", choices: ["", "", "", ""], answer: 0, d: 2 };
      W.questions.push(nq); B.openQ = nq.id; bookEditor();
    } }, "+ 이 챕터에 문제 추가"));
}
function qCard(q, mark) {
  const open = B.openQ === q.id;
  if (!open) return h("div", { class: "qc", onclick: () => { B.openQ = q.id; bookEditor(); } },
    h("div", { class: "qn" }, `${q.chapter}-${q.no}`),
    h("div", { style: "flex:1;min-width:0" },
      h("div", null, q.question || h("i", { class: "muted" }, "(문제 문구 없음)"), " ", h("span", { class: "pill lv" + q.d }, LV[q.d] || "중")),
      h("ol", { class: "qch" }, q.choices.map((c, i) => h("li", { class: i === q.answer ? "right" : null }, c || "—")))),
    h("span", { class: "small muted" }, "눌러서 고치기"));
  const L = (s) => String(s || "").replace(/\s+/g, "").length;
  const lenNote = h("span", { class: "small muted" });
  const upLen = () => { const ls = q.choices.map(L); const a = ls[q.answer]; lenNote.textContent = `글자 수(띄어쓰기 뺌) ${ls.join(" / ")}` + (a > Math.max(...ls.filter((_, i) => i !== q.answer)) ? " · 정답이 혼자 가장 길어요" : ""); };
  upLen();
  return h("div", { class: "qc open" },
    h("div", { class: "qn" }, `${q.chapter}-${q.no}`),
    h("div", { style: "flex:1;min-width:0" },
      h("label", { class: "f" }, "문제", h("textarea", { rows: 2, oninput: (e) => { q.question = e.target.value; mark(); } }, q.question)),
      h("div", { class: "f" }, h("span", null, "보기 (정답에 동그라미)"),
        q.choices.map((c, i) => h("div", { class: "ch-row" },
          h("input", { type: "radio", name: "ans-" + q.id, checked: i === q.answer, "aria-label": `${NUM[i]} 정답으로`, onchange: () => { q.answer = i; mark(); upLen(); } }),
          h("span", null, NUM[i]),
          h("input", { type: "text", value: c, oninput: (e) => { q.choices[i] = e.target.value; mark(); upLen(); } })))),
      lenNote,
      h("div", { class: "bar", style: "margin-top:8px" },
        h("label", { class: "small" }, "난이도 ",
          h("select", { onchange: (e) => { q.d = Number(e.target.value); mark(); } }, [1, 2, 3].map((d) => h("option", { value: d, selected: q.d === d }, LV[d])))),
        h("span", { style: "flex:1" }),
        h("button", { class: "btn danger", type: "button", onclick: () => {
          if (!confirm(`${q.chapter}-${q.no} 문제를 지울까요? (저장해야 반영돼요)`)) return;
          const W = B.work; W.questions = W.questions.filter((x) => x.id !== q.id); renumber(W); B.openQ = null; bookEditor();
        } }, "문제 삭제"),
        h("button", { class: "btn", type: "button", onclick: () => { B.openQ = null; bookEditor(); } }, "접기"))));
}
function renumber(W) {
  const by = {};
  W.questions.sort((x, y) => x.chapter - y.chapter || x.no - y.no).forEach((q) => { by[q.chapter] = (by[q.chapter] || 0) + 1; q.no = by[q.chapter]; });
  W.chapters.forEach((c) => { c.count = by[c.no] || 0; });
  W.count = W.questions.length;
}

/* ---------- 저장 ---------- */
function validate(W) {
  if (!String(W.title || "").trim()) return "도서명을 넣어 주세요";
  for (const c of W.chapters) if (!String(c.title || "").trim()) return `${c.no}장 이름을 넣어 주세요`;
  for (const q of W.questions) {
    const at = `${q.chapter}-${q.no}`;
    if (!String(q.question || "").trim()) return `${at} 문제 문구를 넣어 주세요`;
    const cs = q.choices.map((c) => String(c || "").trim());
    if (cs.some((c) => !c)) return `${at} 보기 4개를 모두 넣어 주세요`;
    if (new Set(cs).size < 4) return `${at} 보기가 서로 겹쳐요`;
    if (!(q.answer >= 0 && q.answer < 4)) return `${at} 정답을 골라 주세요`;
  }
  return null;
}
const qPub = (q) => ({ id: q.id, chapter: q.chapter, no: q.no, question: q.question, choices: q.choices, answer: q.answer, d: q.d, ...(q.p != null ? { p: q.p } : {}) });
function diff(base, W, by, at) {
  const out = [], common = { bookId: W.id, title: W.title, by, at, synced: false };
  const bm = {}, am = {};
  META_KEYS.forEach((k) => { if ((base[k] ?? "") !== (W[k] ?? "")) { bm[k] = base[k] ?? null; am[k] = W[k] ?? null; } });
  if (Object.keys(am).length) out.push({ ...common, kind: "book", before: bm, after: am });
  const bc = new Map(base.chapters.map((c) => [c.no, c.title]));
  W.chapters.forEach((c) => { if (bc.get(c.no) !== c.title) out.push({ ...common, kind: "chapter", before: { no: c.no, title: bc.get(c.no) || "" }, after: { no: c.no, title: c.title } }); });
  const bq = new Map(base.questions.map((q) => [q.id, q])), wq = new Map(W.questions.map((q) => [q.id, q]));
  W.questions.forEach((q) => {
    const o = bq.get(q.id);
    if (!o) out.push({ ...common, kind: "q-add", after: { ...qPub(q), chapterTitle: (W.chapters.find((c) => c.no === q.chapter) || {}).title || "" } });
    else if (o.question !== q.question || o.answer !== q.answer || o.d !== q.d || JSON.stringify(o.choices) !== JSON.stringify(q.choices)) out.push({ ...common, kind: "q-edit", before: qPub(o), after: qPub(q) });
  });
  base.questions.forEach((q) => { if (!wq.has(q.id)) out.push({ ...common, kind: "q-del", before: qPub(q) }); });
  return out;
}
async function save(btn) {
  const W = B.work;
  W.title = W.title.trim(); W.author = (W.author || "").trim(); W.publisher = (W.publisher || "").trim();
  W.curr = String(W.curr || "").split(",").map((s) => s.trim()).filter(Boolean).join(", "); W.level = W.level ? String(W.level) : "";
  W.questions.forEach((q) => { q.question = q.question.trim(); q.choices = q.choices.map((c) => String(c).trim()); });
  W.chapters.forEach((c) => { c.title = c.title.trim(); });
  renumber(W);
  const err = validate(W); if (err) return toast(err);
  if (!dirty()) return toast("바뀐 내용이 없어요");
  const by = F.auth.currentUser.email, at = Date.now();
  const edits = diff(B.base, W, by, at);
  if (!confirm(`${edits.length}건을 저장할까요? 책자람 사이트에는 바로 보여요.`)) return;
  btn.disabled = true;
  try {
    const doc = { ...clone(W), questions: W.questions.map(qPub), updatedAt: at, editedBy: by };
    const meta = { title: W.title, author: W.author, publisher: W.publisher, lang: W.lang, grade: W.grade, level: W.level ? +W.level : null, curr: W.curr || "", hidden: !!W.hidden, count: W.count, chapters: W.chapters, updatedAt: at };
    const b = fs.writeBatch(F.db);
    b.set(fs.doc(F.db, "site_books", W.id), doc);
    b.set(fs.doc(F.db, "site", "index"), { books: { [W.id]: meta }, updatedAt: at }, { merge: true });
    edits.forEach((e) => b.set(fs.doc(fs.collection(F.db, "edits")), e));
    await b.commit();
    W.updatedAt = at; B.base = clone(W);
    toast("저장했어요. 사이트에 바로 보여요");
    await Promise.all([loadList(), loadPending()]).catch(() => {});
    bookEditor();
  } catch (x) { toast(F.errText(x)); }
  btn.disabled = false;
}
