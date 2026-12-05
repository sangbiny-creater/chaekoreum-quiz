// 백오피스 '도서' 탭: 사이트에 공개된 책의 정보·챕터 이름·문제를 손으로 고친다.
//  저장하면 Firestore site_books/{id} · site/index 에 쓰고(사이트가 바로 이걸 씀), edits 에 변경 기록을 남긴다.
//  도서DB(claude.ai 아티팩트)는 밖에서 쓸 수 없어서, Claude가 '동기화' 화면의 기록을 읽어 도서DB에 옮긴 뒤 '반영 완료'를 누른다.
//  책 본문·근거 문장은 여기에 없다 (공개 데이터와 같은 모양만 다룬다).
import * as F from "../fb.js?v=20261204c";
const { fs } = F;

const LANGS = { ko: "한글", en: "영어" };
const GRADES = { pre: "예비초", g12: "초1~2", g34: "초3~4", g56: "초5~6" };
const LV = { 1: "하", 2: "중", 3: "상" };
const NUM = ["①", "②", "③", "④"];
const META_KEYS = ["title", "author", "publisher", "lang", "grade", "hidden"];
const B = { list: null, sel: null, base: null, work: null, q: "", pending: null, openQ: null };

let h, toast, fmt, app;
export function initBooks(ctx) { ({ h, toast, fmt, app } = ctx); }

const clone = (o) => JSON.parse(JSON.stringify(o));
const rid = () => "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const ms = (t) => (typeof t === "number" ? t : t && t.toMillis ? t.toMillis() : 0);

/* ---------- 불러오기: 정적 데이터(사이트) + 백오피스에서 고친 것(Firestore) 가운데 새것 ---------- */
async function getJSON(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(url); return r.json(); }
async function liveIndex() { const s = await fs.getDoc(fs.doc(F.db, "site", "index")); return s.exists() ? s.data().books || {} : {}; }
async function loadList() {
  const [stat, live] = await Promise.all([getJSON("../data/books.json").then((d) => d.books || []), liveIndex()]);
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
  b.questions = (b.questions || []).slice().sort((x, y) => x.chapter - y.chapter || x.no - y.no);
  b.chapters = (b.chapters || []).slice().sort((x, y) => x.no - y.no);
  return b;
}
async function loadPending() {
  const qs = await fs.getDocs(fs.query(fs.collection(F.db, "edits"), fs.where("synced", "==", false), fs.limit(500)));
  B.pending = qs.docs.map((d) => ({ _id: d.id, ...d.data() })).sort((a, b) => ms(a.at) - ms(b.at));
}

/* ---------- 목록 ---------- */
export async function booksView(reload) {
  if (!B.list || reload) {
    app.replaceChildren(h("p", { class: "muted center" }, "책 목록을 불러오는 중…"));
    try { await Promise.all([loadList(), loadPending()]); } catch (e) { return app.replaceChildren(h("p", { class: "center", style: "color:var(--bad)" }, F.errText(e))); }
  }
  if (B.sel) return bookEditor();
  const q = B.q.trim().toLowerCase();
  const list = B.list.filter((b) => !q || `${b.title} ${b.author || ""} ${b.publisher || ""}`.toLowerCase().includes(q));
  const byBook = {}; (B.pending || []).forEach((e) => { byBook[e.bookId] = (byBook[e.bookId] || 0) + 1; });
  app.replaceChildren(
    syncCard(),
    h("div", { class: "card" },
      h("div", { class: "bar" },
        h("input", { type: "search", placeholder: "책 제목·지은이·출판사 검색", value: B.q, oninput: (e) => { B.q = e.target.value; clearTimeout(B.qt); B.qt = setTimeout(() => { booksView(); const i = app.querySelector(".card .bar input[type=search]"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); } }),
        h("button", { class: "btn", type: "button", onclick: () => booksView(true) }, "새로고침")),
      h("p", { class: "small muted" }, `사이트에 올라간 책 ${list.length}권 · 새 책 등록, 사진 올리기, Claude로 문제 만들기는 도서DB에서 해요.`),
      h("div", { class: "tbl-wrap" }, h("table", null,
        h("thead", null, h("tr", null, ["도서명", "지은이", "학년", "문제", "상태", "마지막 수정"].map((t) => h("th", null, t)))),
        h("tbody", null, list.map((b) => h("tr", { onclick: () => openBook(b.id) },
          h("td", null, b.title, byBook[b.id] ? h("span", { class: "pill bad", style: "margin-left:6px" }, `도서DB 반영 대기 ${byBook[b.id]}`) : null),
          h("td", { class: "small" }, b.author || "—"),
          h("td", null, GRADES[b.grade] || "—"),
          h("td", null, b.count != null ? b.count : "—"),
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
function describe(e) {
  const qn = (q) => (q ? `${q.chapter}-${q.no}` : "");
  switch (e.kind) {
    case "book": return `책 정보 수정 (${Object.keys(e.after || {}).map((k) => ({ title: "도서명", author: "지은이", publisher: "출판사", lang: "언어", grade: "학년", hidden: "공개 여부" }[k] || k)).join(", ")})`;
    case "chapter": return `${e.after.no}장 이름: ${e.before.title} → ${e.after.title}`;
    case "q-edit": return `문제 ${qn(e.after)} 수정`;
    case "q-add": return `문제 ${qn(e.after)} 추가`;
    case "q-del": return `문제 ${qn(e.before)} 삭제`;
    default: return e.kind;
  }
}

/* ---------- 책 한 권 고치기 ---------- */
async function openBook(id) {
  B.sel = id; B.openQ = null;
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
  const cover = W.cover ? h("img", { src: "../" + W.cover, alt: "", class: "bk-cover" }) : null;
  app.replaceChildren(
    h("div", { class: "bar" }, h("button", { class: "btn", type: "button", onclick: back }, "← 책 목록"), h("span", { style: "flex:1" }), state, mkSave()),
    h("div", { class: "card" },
      h("div", { class: "bk-head" }, cover,
        h("div", { style: "flex:1;min-width:0" },
          h("h2", null, "책 정보"),
          h("label", { class: "f" }, "도서명", inp("title")),
          h("div", { class: "bk-grid" },
            h("label", { class: "f" }, "지은이", inp("author", "예: 고정욱 글, 이예숙 그림")),
            h("label", { class: "f" }, "출판사", inp("publisher")),
            h("label", { class: "f" }, "언어", sel(W.lang, LANGS, (v) => { W.lang = v; mark(); })),
            h("label", { class: "f" }, "학년", sel(W.grade, GRADES, (v) => { W.grade = v; mark(); }))),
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
    const meta = { title: W.title, author: W.author, publisher: W.publisher, lang: W.lang, grade: W.grade, hidden: !!W.hidden, count: W.count, chapters: W.chapters, updatedAt: at };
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
