// 독서기록 › 읽은 책: 퀴즈까지 푼 책 + 직접 기록한 책(문제가 없는 책까지) (한글책·영어책, 쪽수, 단계, 별점, 메모)
//  저장: accounts/{uid}/profiles/{pid}/books/{자동 id}  {t 제목, a 지은이, p 출판사, isbn, kind "ko"|"en", pg 쪽수, lv 단계(문자열, 비면 ""),
//          how "self"|"aloud", d "YYYY-MM-DD", star 0~5, memo, bid 책자람 책 id, at}
//  여기 기록은 방 크기·포인트·단계에 세지 않는다 (그건 문제를 푼 기록으로만). 학년도: 3월 ~ 다음 해 2월.
//  화면 머리·탭은 app.js 의 logView 가 그리고, 여기서는 '읽은 책' 탭 본문만 만든다.

let C = null;          // app.js 가 넘겨 주는 도구들 (initDiary)
const D = { key: "", books: null, loading: null, err: "", year: 0, unit: "n", kind: "all", lang: "all", q: "", month: "", more: 0 };  // kind: all|quiz|read, lang: all|ko|en

export const KINDS = { ko: "한글책", en: "영어책" };
export const LEVELS = { ko: ["0","1","2","3","4","5","6","7","8","9","10"], en: ["1","2","3","4","5","6","7","8","9","10"] };
export const HOW = { self: "혼자 읽었어요", aloud: "읽어 줬어요" };

export function initDiary(ctx) { C = ctx; }
const h = (...a) => C.h(...a);

/* ---------- 날짜 ---------- */
const pad = (n) => String(n).padStart(2, "0");
const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => dstr(new Date());
const schoolYear = (s) => { const y = +s.slice(0, 4), m = +s.slice(5, 7); return m >= 3 ? y : y - 1; };
const yearMonths = (y) => [3,4,5,6,7,8,9,10,11,12,1,2].map((m) => `${m >= 3 ? y : y + 1}-${pad(m)}`);
const fmtD = (s) => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;
const num = (n) => Number(n || 0).toLocaleString("ko-KR");

/* ---------- 불러오기 · 저장 ---------- */
const col = (name) => C.fs.collection(C.F.db, "accounts", C.A.user.uid, "profiles", C.A.cur.id, name);
const keyNow = () => (C.A.user && C.A.cur ? C.A.user.uid + "/" + C.A.cur.id : "");
export const loaded = () => D.key === keyNow() && !!D.books;
export const loadErr = () => D.err;
export async function ensureLoaded() {
  const k = keyNow();
  D.err = "";
  if (D.key === k && D.books) return;
  if (D.key !== k) { D.key = k; D.books = null; D.loading = null; D.month = ""; D.q = ""; }
  if (!D.loading) D.loading = (async () => {
    const bs = await C.fs.getDocs(col("books"));   // 실제 Firestore 는 limit 최대 10000 — 한 사람 기록이라 전부 읽는다
    if (D.key !== k) return;
    D.books = bs.docs.map((d) => ({ id: d.id, ...d.data() }));
    await migrateOldLogs();
    await autoLink();
  })().catch((e) => { D.err = C.F.errText(e); throw e; }).finally(() => { D.loading = null; });
  await D.loading;
}
// 지난번 '직접 남긴 기록'(사용자 문서의 logs 칸)을 책벌레로 옮긴다
async function migrateOldLogs() {
  const logs = Array.isArray(C.A.cur.logs) ? C.A.cur.logs.filter((x) => x && x.t && x.d) : [];
  if (!logs.length) return;
  const b = C.fs.writeBatch(C.F.db);
  const add = [];
  logs.forEach((x) => {
    const book = x.id && C.books().find((y) => y.id === x.id);
    const rec = clean({ t: x.t, kind: book && book.lang === "en" ? "en" : "ko", how: x.k === "aloud" ? "aloud" : "self", d: x.d, bid: x.id || "", a: book ? book.author : "", p: book ? book.publisher : "", at: x.at || Date.now() });
    const ref = C.fs.doc(col("books")); b.set(ref, rec); add.push({ id: ref.id, ...rec });
  });
  b.update(C.profRef(C.A.cur.id), { logs: C.fs.deleteField() });
  await b.commit();
  delete C.A.cur.logs;
  D.books.push(...add);
}
function clean(r) {
  const o = {
    t: String(r.t || "").trim().slice(0, 200), a: String(r.a || "").trim().slice(0, 120), p: String(r.p || "").trim().slice(0, 80),
    isbn: String(r.isbn || "").replace(/[^0-9Xx]/g, "").slice(0, 13), kind: r.kind === "en" ? "en" : "ko",
    pg: Math.max(0, Math.min(5000, parseInt(r.pg, 10) || 0)), lv: r.lv == null ? "" : String(r.lv).trim().slice(0, 4),
    how: r.how === "aloud" ? "aloud" : "self", d: /^\d{4}-\d{2}-\d{2}$/.test(r.d || "") ? r.d : today(),
    star: Math.max(0, Math.min(5, parseInt(r.star, 10) || 0)), memo: String(r.memo || "").trim().slice(0, 500), bid: String(r.bid || ""), at: r.at || Date.now(),
  };
  if (r.newAt) o.newAt = r.newAt;       // 읽을 땐 책자람에 없다가 나중에 들어온 책 (알림)
  if (r.newSeen) o.newSeen = true;      // 그 알림을 확인함
  return o;
}
// 제목이 책자람 책과 같으면 그 책으로 이어 준다 (표지·책 화면 연결)
const normT = (t) => String(t || "").toLowerCase().replace(/[\s:·.,!?'"()\-]/g, "");
function linkBook(rec) { if (rec.bid) return rec; const b = C.books().find((x) => normT(x.title) === normT(rec.t)); return b ? { ...rec, bid: b.id } : rec; }
async function saveBook(id, rec) {
  rec = linkBook(clean(rec));
  if (id) { await C.fs.setDoc(C.fs.doc(col("books"), id), rec); const i = D.books.findIndex((x) => x.id === id); if (i >= 0) D.books[i] = { id, ...rec }; }
  else { const ref = C.fs.doc(col("books")); await C.fs.setDoc(ref, rec); D.books.push({ id: ref.id, ...rec }); }
  return rec;
}
// 기록한 책이 책자람에 있고 아직 퀴즈를 안 풀었으면 바로 풀러 가게 알려 준다
function quizOffer(rec, isNew) {
  const b = rec && rec.bid ? C.books().find((x) => x.id === rec.bid) : null;
  if (!b || C.quizBooks().some((q) => q.book.id === b.id)) return false;
  const d = C.openModal();
  d.append(h("div", { class: "login-in rb-offer" },
    h("div", { class: "acc-h" }, h("h2", null, isNew ? "기록했어요!" : "고쳤어요!"), C.xBtn()),
    h("div", { class: "rb-offer-b" }, C.coverEl(b),
      h("div", null, h("b", null, b.title), h("p", null, "이 책은 책자람에 퀴즈가 있어요."), h("p", { class: "small muted" }, "퀴즈를 끝까지 풀면 '퀴즈까지 푼 책'이 돼요."))),
    h("div", { class: "acc-actions" },
      h("button", { type: "button", class: "btn", onclick: C.closeModal }, "나중에"),
      h("a", { class: "btn primary", href: "#book/" + encodeURIComponent(b.id), onclick: () => C.closeModal() }, "퀴즈 풀러 가기"))));
  return true;
}
async function delBook(id) { await C.fs.deleteDoc(C.fs.doc(col("books"), id)); D.books = D.books.filter((x) => x.id !== id); }
// 읽을 땐 책자람에 없던 책이 새로 들어왔으면 이어 주고 '새로 들어옴'으로 표시한다 (불러올 때마다 확인)
async function autoLink() {
  const idx = {}; C.books().forEach((b) => { idx[normT(b.title)] = b; });
  const hits = D.books.filter((r) => !r.bid && idx[normT(r.t)]);
  if (!hits.length) return;
  const now = Date.now(), b = C.fs.writeBatch(C.F.db);
  hits.forEach((r) => { r.bid = idx[normT(r.t)].id; r.newAt = now; b.update(C.fs.doc(col("books"), r.id), { bid: r.bid, newAt: now }); });
  await b.commit().catch(() => {});
}
// 알림: 새로 들어왔는데 아직 퀴즈를 안 푼 책
export function newBooks() {
  if (!loaded()) return [];
  const q = new Set(C.quizBooks().map((x) => x.book.id)), byId = Object.fromEntries(C.books().map((b) => [b.id, b]));
  return D.books.filter((r) => r.newAt && !r.newSeen && r.bid && byId[r.bid] && !q.has(r.bid)).map((r) => ({ rec: r, book: byId[r.bid] }));
}
async function seeNew(list) {
  const b = C.fs.writeBatch(C.F.db);
  list.forEach(({ rec }) => { rec.newSeen = true; b.update(C.fs.doc(col("books"), rec.id), { newSeen: true }); });
  await b.commit().catch((e) => C.toast(C.F.errText(e)));
}
// 계정·사용자를 지울 때 함께 지운다 (app.js 가 부름)
export async function deleteDiary(pidRef) {
  for (const name of ["books"]) {
    for (;;) {
      const qs = await C.fs.getDocs(C.fs.query(C.fs.collection(pidRef, name), C.fs.limit(400)));
      if (qs.empty) break;
      const b = C.fs.writeBatch(C.F.db); qs.docs.forEach((d) => b.delete(d.ref)); await b.commit();
    }
  }
  if (D.key.endsWith("/" + pidRef.id)) { D.key = ""; D.books = null; }
}
// 다음에 읽을 책 추천용: 책벌레에 적은 책자람 책 id
export const diaryBookIds = () => (D.key === keyNow() && D.books ? D.books.map((x) => x.bid).filter(Boolean) : []);

/* ---------- 화면: 독서기록 › 읽은 책 ---------- */
//  읽은 책 = 책자람에서 퀴즈까지 끝까지 푼 책 + 직접 기록한 책(문제가 없거나 아직 안 푼 책).
//  같은 책자람 책을 퀴즈도 풀고 기록도 했으면 한 줄로 합친다 (기록에 적은 쪽수·단계·별점·메모를 함께 보여 줌).
export const count = () => (loaded() ? items().length : null);
const bookPg = (b) => (b.chapters || []).reduce((s, c) => s + (+c.pages || 0), 0);
function items() {
  const byId = Object.fromEntries(C.books().map((b) => [b.id, b]));
  const quiz = C.quizBooks();                 // [{book, first, last, n, best, stars}]
  const recBy = {};
  D.books.forEach((r) => { if (r.bid && (!recBy[r.bid] || r.d > recBy[r.bid].d)) recBy[r.bid] = r; });
  const qIds = new Set(quiz.map((q) => q.book.id));
  const out = quiz.map((q) => { const r = recBy[q.book.id] || null;
    return { key: "q" + q.book.id, quiz: q, rec: r, book: q.book, t: q.book.title, d: r ? r.d : dstr(new Date(q.last || q.first || Date.now())),
      kind: r ? r.kind : (q.book.lang === "en" ? "en" : "ko"), pg: (r && r.pg) || bookPg(q.book), lv: r ? r.lv : "", star: r ? r.star : 0, memo: r ? r.memo : "", how: r ? r.how : "self" }; });
  D.books.forEach((r) => { if (r.bid && qIds.has(r.bid) && recBy[r.bid] === r) return;   // 퀴즈 책과 합친 기록
    const b = r.bid ? byId[r.bid] : null;
    out.push({ key: "r" + r.id, quiz: null, rec: r, book: b, t: r.t, d: r.d, kind: r.kind, pg: r.pg, lv: r.lv, star: r.star, memo: r.memo, how: r.how }); });
  return out.sort((x, y) => y.d.localeCompare(x.d) || ((y.rec && y.rec.at) || 0) - ((x.rec && x.rec.at) || 0));
}
export function readTab() {
  if (!D.year) D.year = schoolYear(today());
  const rerender = () => C.rerender();
  const all = items();
  const nQ = all.filter((x) => x.quiz).length, nR = all.length - nQ;
  const unitL = D.unit === "p" ? "쪽" : "권";
  const val = (l) => (D.unit === "p" ? l.reduce((s, x) => s + (x.pg || 0), 0) : l.length);

  // 위: 기록 버튼 + 전체/퀴즈까지/읽기만
  const filt = (k, l, n) => h("button", { type: "button", class: "rb-f" + (D.kind === k ? " on" : ""), "aria-pressed": String(D.kind === k), onclick: () => { D.kind = k; D.more = 0; rerender(); } },
    h("b", null, num(n)), h("span", null, l));
  const top = h("div", { class: "rb-top" },
    h("div", { class: "rb-fs", role: "group", "aria-label": "읽은 책 나눠 보기" },
      filt("all", "전체 읽은 책", all.length), filt("quiz", "퀴즈까지 푼 책", nQ), filt("read", "읽기만 한 책", nR)));
  const fresh = newBooks();
  const notice = fresh.length ? h("div", { class: "rb-new", role: "status" },
    h("div", null, h("b", null, `읽었던 책 ${fresh.length}권이 책자람에 새로 들어왔어요!`), h("p", { class: "small" }, "이제 퀴즈를 풀 수 있어요."),
      h("div", { class: "rb-new-l" }, fresh.slice(0, 8).map(({ book }) => h("a", { href: "#book/" + encodeURIComponent(book.id) }, C.coverEl(book), h("span", null, book.title))))),
    h("button", { type: "button", class: "btn sm", onclick: async () => { await seeNew(fresh); rerender(); } }, "알았어요")) : null;
  if (!all.length) return h("div", null, top, h("div", { class: "empty" }, h("p", null, "아직 읽은 책이 없어요."),
    h("p", { class: "small muted" }, "책자람에서 퀴즈를 끝까지 풀면 여기에 모이고, 문제가 없는 책은 '+ 읽은 책 기록하기'로 남길 수 있어요."),
    h("a", { class: "btn", href: "#books" }, "책 고르러 가기")));

  // 이 학년도 요약 (잠수네 책벌레처럼: 권수·쪽수·한글:영어·이번 달)
  const inYear = all.filter((x) => schoolYear(x.d) === D.year);
  const yKo = inYear.filter((x) => x.kind !== "en"), yEn = inYear.filter((x) => x.kind === "en");
  const pages = (l) => l.reduce((s2, x) => s2 + (x.pg || 0), 0);
  const ym = today().slice(0, 7), mon = all.filter((x) => x.d.startsWith(ym));
  const cards = h("div", { class: "dy-cards" },
    card("이 학년도 읽은 책", `${num(inYear.length)}권`, `한글 ${num(yKo.length)} · 영어 ${num(yEn.length)}`),
    card("이 학년도 쪽수", `${num(pages(inYear))}쪽`, inYear.some((x) => !x.pg) ? `쪽수 안 적은 책 ${inYear.filter((x) => !x.pg).length}권` : "모두 쪽수가 있어요"),
    card(`한글 : 영어 (${unitL})`, yKo.length && yEn.length ? `1 : ${(val(yEn) / Math.max(1, val(yKo))).toFixed(1)}` : "—", "이 학년도 기준"),
    card("이번 달", `${num(mon.length)}권`, `${num(pages(mon))}쪽`));
  const per = yearMonths(D.year).map((m) => { const l = inYear.filter((x) => x.d.startsWith(m)); return { m, q: val(l.filter((x) => x.quiz)), r: val(l.filter((x) => !x.quiz)) }; });
  const max = Math.max(1, ...per.map((x) => x.q + x.r));
  const ys = new Set([schoolYear(today())]); all.forEach((x) => ys.add(schoolYear(x.d)));
  const chart = h("section", { class: "dy-box" },
    h("div", { class: "dy-bh" },
      h("h2", null, `${D.year}학년도 `, h("span", { class: "muted" }, `${num(val(inYear))}${unitL}`)),
      h("div", { class: "row rb-ctl" },
        h("select", { class: "field dy-year", "aria-label": "학년도", onchange: (e) => { D.year = +e.target.value; D.month = ""; rerender(); } },
          [...ys].sort((a, b) => b - a).map((y) => h("option", { value: y, selected: y === D.year }, `${y}학년도 (${y}.3~${y + 1}.2)`))),
        h("div", { class: "dy-unit", role: "group", "aria-label": "단위" }, pill("권수", D.unit === "n", () => { D.unit = "n"; rerender(); }), pill("쪽수", D.unit === "p", () => { D.unit = "p"; rerender(); })))),
    legend([["퀴즈까지 푼 책", "var(--accent)"], ["읽기만 한 책", "var(--sprout)"]]),
    h("div", { class: "dy-bars" }, per.map((x) => h("button", { type: "button", class: "dy-bar" + (D.month === x.m ? " on" : ""), title: `${+x.m.slice(5)}월: 퀴즈 ${num(x.q)}${unitL}, 읽기만 ${num(x.r)}${unitL}`,
      onclick: () => { D.month = D.month === x.m ? "" : x.m; D.more = 0; rerender(); } },
      h("span", { class: "n" }, x.q + x.r ? num(x.q + x.r) : ""),
      h("span", { class: "stack" }, h("i", { style: `height:${(x.r / max) * 100}%;background:var(--sprout)` }), h("i", { style: `height:${(x.q / max) * 100}%;background:var(--accent)` })),
      h("small", null, `${+x.m.slice(5)}월`)))),
    h("p", { class: "small muted" }, "막대를 누르면 그 달에 읽은 책만 아래에 보여요."));

  // 단계별 (한글책 0~10단계, 영어책 1~10단계)
  const lvRow = (kind) => { const l = inYear.filter((x) => (kind === "en") === (x.kind === "en")); const tot = Math.max(1, val(l));
    return h("tr", null, h("th", null, KINDS[kind]), [...LEVELS[kind], ""].map((lv) => { const v = val(l.filter((x) => String(x.lv ?? "") === lv));
      return h("td", { class: v ? "" : "zero" }, v ? [h("b", null, num(v)), h("small", null, `${Math.round((v / tot) * 100)}%`)] : "·"); }),
      h("td", { class: "sum" }, h("b", null, num(val(l))))); };
  const lvBox = h("section", { class: "dy-box" },
    h("div", { class: "dy-bh" }, h("h2", null, `단계별로 읽은 ${D.unit === "p" ? "쪽수" : "책"}`), h("span", { class: "small muted" }, "단계는 책을 기록할 때 골라요")),
    ["ko", "en"].map((k) => h("div", { class: "dy-tw" }, h("table", { class: "dy-lv" },
      h("thead", null, h("tr", null, h("th", null, ""), [...LEVELS[k], ""].map((l) => h("th", null, l === "" ? "미지정" : `${l}단계`)), h("th", null, "합계"))),
      h("tbody", null, lvRow(k))))));

  // 목록
  let list = all;
  if (D.lang !== "all") list = list.filter((x) => (D.lang === "en") === (x.kind === "en"));
  if (D.kind === "quiz") list = list.filter((x) => x.quiz); else if (D.kind === "read") list = list.filter((x) => !x.quiz);
  if (D.month) list = list.filter((x) => x.d.startsWith(D.month));
  const q = D.q.trim().toLowerCase();
  if (q) list = list.filter((x) => (x.t + " " + ((x.rec && x.rec.a) || (x.book && x.book.author) || "") + " " + (x.memo || "")).toLowerCase().includes(q));
  const shown = list.slice(0, 60 + D.more);
  const search = h("input", { type: "search", class: "field", placeholder: "제목·지은이·메모로 찾기", value: D.q,
    oninput: (e) => { D.q = e.target.value; clearTimeout(search.__t); search.__t = setTimeout(() => { const pos = e.target.selectionStart; rerender(); const s = document.querySelector(".rb-list-h input[type=search]"); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }, 300); } });
  const groups = []; shown.forEach((x) => { const k = x.d.slice(0, 7); if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, items: [] }); groups[groups.length - 1].items.push(x); });
  const row = (x) => {
    const b = x.book;
    const meta = [KINDS[x.kind], x.lv !== "" && x.lv != null ? `${x.lv}단계` : "", x.pg ? `${num(x.pg)}쪽` : "", x.how === "aloud" ? "읽어 줬어요" : "", fmtD(x.d)].filter(Boolean).join(" · ");
    const badge = x.quiz
      ? h("span", { class: "rb-badge quiz" }, "퀴즈 완료 ", h("span", { class: "rb-qs", "aria-label": `퀴즈 별 ${x.quiz.stars}개` }, [0, 1, 2].map((i) => h("i", { class: i < x.quiz.stars ? "" : "off" }, "★"))))
      : x.rec && x.rec.newAt && !x.rec.newSeen && b ? h("span", { class: "rb-badge new" }, "책자람에 새로 들어옴")
      : h("span", { class: "rb-badge" }, "읽기만");
    const acts = [];
    if (!x.quiz && b) acts.push(h("a", { class: "btn sm primary", href: "#book/" + encodeURIComponent(b.id) }, "퀴즈 풀기"));
    acts.push(h("button", { type: "button", class: "btn sm", onclick: () => (x.rec ? openBookForm(x.rec, null, rerender) : openBookForm(null, b, rerender, { d: x.d })) }, x.rec ? "고치기" : "기록 더하기"));
    return h("li", null,
      b ? h("a", { href: "#book/" + encodeURIComponent(b.id) }, C.coverEl(b)) : h("span", { class: "dy-nocover " + x.kind, "aria-hidden": "true" }, x.kind === "en" ? "EN" : "가"),
      h("div", { class: "dy-t" }, h("div", { class: "rb-tl" }, h("b", null, x.t), badge),
        h("div", { class: "small muted" }, meta, x.star ? h("span", { class: "dy-stars", "aria-label": `별점 ${x.star}점` }, " " + "★".repeat(x.star)) : null,
          x.quiz ? ` · 퀴즈 ${x.quiz.n}번 · 최고 ${x.quiz.best}%` : ""),
        x.memo ? h("div", { class: "dy-memo" }, x.memo) : null),
      h("div", { class: "rb-acts" }, acts));
  };
  const listBox = h("section", { class: "dy-box" },
    h("div", { class: "dy-list-h rb-list-h" },
      h("h2", null, D.month ? `${+D.month.slice(0, 4)}년 ${+D.month.slice(5)}월` : { all: "모든 읽은 책", quiz: "퀴즈까지 푼 책", read: "읽기만 한 책" }[D.kind], h("span", { class: "sh-n" }, `${num(list.length)}권`)),
      D.month ? h("button", { type: "button", class: "btn sm", onclick: () => { D.month = ""; rerender(); } }, "모든 달 보기") : null,
      h("div", { class: "dy-unit" }, pill("전체", D.lang === "all", () => { D.lang = "all"; rerender(); }), pill("한글책", D.lang === "ko", () => { D.lang = "ko"; rerender(); }), pill("영어책", D.lang === "en", () => { D.lang = "en"; rerender(); })),
      search),
    list.length ? groups.map((g) => h("div", null, h("h3", { class: "lp-d" }, `${+g.k.slice(0, 4)}년 ${+g.k.slice(5)}월`), h("ol", { class: "dy-list" }, g.items.map(row))))
      : h("p", { class: "empty" }, "조건에 맞는 책이 없어요."),
    list.length > shown.length ? h("button", { type: "button", class: "btn", style: "margin-top:12px", onclick: () => { D.more += 100; rerender(); } }, `더 보기 (${num(list.length - shown.length)}권 남음)`) : null);

  if (!all.length) return h("div", { class: "dy rb" }, h("div", { class: "empty rb-empty" },
    h("h2", null, "아직 읽은 책이 없어요"),
    h("p", null, "책자람에 없는 책도 기록할 수 있어요. 위의 '+ 읽은 책 기록하기'를 눌러 제목을 찾거나 직접 적어 보세요."),
    h("p", { class: "small muted" }, "한글책·영어책, 단계, 쪽수, 별점, 메모를 남기면 학년도별·달별·단계별로 모아서 보여 줘요. 책자람 퀴즈를 끝까지 푼 책은 저절로 여기에 들어와요."),
    h("button", { type: "button", class: "btn primary big", onclick: () => openBookForm(null, null, rerender) }, "+ 첫 책 기록하기")));
  return h("div", { class: "dy rb" }, notice, top, cards, chart, lvBox, listBox);
}
const card = (k, v, sub) => h("div", { class: "dy-card" }, h("small", null, k), h("b", null, v), sub ? h("span", null, sub) : null);
const pill = (label, on, onclick) => h("button", { type: "button", class: "sort-pill", "aria-pressed": String(!!on), onclick }, label);
const legend = (items) => h("div", { class: "dy-legend" }, items.map(([l, c]) => h("span", null, h("i", { style: `background:${c}` }), l)));

/* ----- 책 기록 창 ----- */
export async function openBookForm(rec, book, done, extra) {
  if (!C.profile()) return C.openLogin();
  try { await ensureLoaded(); } catch (e) { return C.toast(C.F.errText(e)); }
  const isNew = !rec;
  const W = rec ? { ...rec } : clean({ t: book ? book.title : "", a: book ? book.author : "", p: book ? book.publisher : "", kind: book && book.lang === "en" ? "en" : "ko",
    pg: book ? (book.chapters || []).reduce((s, c) => s + (+c.pages || 0), 0) : 0, bid: book ? book.id : "", lv: "", d: (extra && extra.d) || today() });
  if (isNew) W.at = 0;
  const d = C.openModal();
  const err = C.errBox();
  const inp = (k, attrs) => h("input", { class: "field", value: W[k] || (attrs && attrs.type === "number" && W[k] ? W[k] : ""), ...attrs, oninput: (e) => { W[k] = e.target.value; } });
  const title = inp("t", { type: "text", maxlength: "200", placeholder: "책 제목", required: true });
  const author = inp("a", { type: "text", maxlength: "120", placeholder: "예: 김리리 글, 김이랑 그림" });
  const pub = inp("p", { type: "text", maxlength: "80", placeholder: "출판사" });
  const pages = h("input", { class: "field", type: "number", min: "0", max: "5000", inputmode: "numeric", placeholder: "쪽수", value: W.pg || "", oninput: (e) => { W.pg = e.target.value; } });
  const isbn = inp("isbn", { type: "text", inputmode: "numeric", maxlength: "17", placeholder: "ISBN (책 뒤 바코드 숫자)" });
  const lvBox = h("select", { class: "field", onchange: (e) => { W.lv = e.target.value; } });
  const drawLv = () => { if (W.lv && !LEVELS[W.kind].includes(String(W.lv))) W.lv = "";
    lvBox.replaceChildren(h("option", { value: "" }, "단계 고르지 않음"), ...LEVELS[W.kind].map((l) => h("option", { value: l, selected: String(W.lv) === l }, `${l}단계`))); };
  const kinds = h("div", { class: "rl-kinds", role: "radiogroup", "aria-label": "구분" });
  const drawK = () => { kinds.replaceChildren(...Object.entries(KINDS).map(([k, l]) => h("button", { type: "button", role: "radio", class: "sort-pill", "aria-checked": String(W.kind === k), "aria-pressed": String(W.kind === k), onclick: () => { W.kind = k; drawK(); drawLv(); } }, l))); };
  const hows = h("div", { class: "rl-kinds", role: "radiogroup", "aria-label": "어떻게 읽었나요" });
  const drawH = () => hows.replaceChildren(...Object.entries(HOW).map(([k, l]) => h("button", { type: "button", role: "radio", class: "sort-pill", "aria-checked": String(W.how === k), "aria-pressed": String(W.how === k), onclick: () => { W.how = k; drawH(); } }, l)));
  const stars = h("div", { class: "dy-starpick", role: "radiogroup", "aria-label": "별점" });
  const drawS = () => stars.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h("button", { type: "button", role: "radio", "aria-checked": String(W.star === n), "aria-label": `별 ${n}개`, class: n <= W.star ? "on" : "", onclick: () => { W.star = W.star === n ? 0 : n; drawS(); } }, "★")));
  const date = h("input", { type: "date", class: "field", value: W.d || today(), max: today(), required: true, onchange: (e) => { W.d = e.target.value; } });
  const memo = h("textarea", { class: "field", rows: "2", maxlength: "500", placeholder: "한 줄 느낌, 아이가 한 말 (선택)", oninput: (e) => { W.memo = e.target.value; } }, W.memo || "");
  drawK(); drawLv(); drawH(); drawS();
  // 제목이 책자람 책과 같으면 '퀴즈가 있어요'를 바로 보여 준다
  const qHint = h("p", { class: "rb-qhint", hidden: true });
  const drawQ = () => { const k = normT(title.value); const b = k ? C.books().find((x) => normT(x.title) === k) : null;
    qHint.hidden = !b; if (!b) return;
    const done = C.quizBooks().some((q) => q.book.id === b.id);
    qHint.replaceChildren(done ? "✔ 이미 퀴즈까지 푼 책이에요." : "🧩 책자람에 이 책 퀴즈가 있어요! 기록하고 나서 바로 풀 수 있어요."); };
  title.addEventListener("input", drawQ); drawQ();

  // 책 찾기: 책자람 책 → 내 책벌레에 있던 책 → 인터넷(구글 북스)
  const fill = (r) => {
    W.t = r.t || W.t; title.value = W.t; drawQ();
    if (r.a) { W.a = r.a; author.value = r.a; }
    if (r.p) { W.p = r.p; pub.value = r.p; }
    if (r.pg) { W.pg = r.pg; pages.value = r.pg; }
    if (r.isbn) { W.isbn = r.isbn; isbn.value = r.isbn; }
    W.kind = r.kind || (/[가-힣]/.test(r.t || "") ? "ko" : "en"); drawK();
    if (r.lv != null && r.lv !== "") W.lv = String(r.lv);
    drawLv();
    W.bid = r.bid || "";
    results.replaceChildren(h("p", { class: "small muted" }, `'${W.t}' 정보를 넣었어요. 틀린 곳은 고쳐 주세요.`));
  };
  const results = h("div", { class: "dy-found" });
  const q = h("input", { type: "search", class: "field", placeholder: "제목이나 ISBN으로 책 찾기", value: isNew && book ? "" : "" });
  const find = async () => {
    const s = q.value.trim(); if (!s) return q.focus();
    const low = s.toLowerCase().replace(/\s+/g, "");
    const mine = []; const seen = new Set();
    C.books().filter((b) => b.title.toLowerCase().replace(/\s+/g, "").includes(low)).slice(0, 5).forEach((b) => mine.push({ src: "책자람", t: b.title, a: b.author, p: b.publisher, kind: b.lang === "en" ? "en" : "ko", pg: (b.chapters || []).reduce((x, c) => x + (+c.pages || 0), 0), bid: b.id }));
    D.books.filter((b) => (b.t.toLowerCase().replace(/\s+/g, "").includes(low) || (b.isbn && b.isbn === s.replace(/\D/g, ""))))
      .forEach((b) => { const k = b.t + "|" + b.a; if (seen.has(k)) return; seen.add(k); if (mine.length < 10) mine.push({ src: "내 기록", t: b.t, a: b.a, p: b.p, kind: b.kind, pg: b.pg, lv: b.lv, isbn: b.isbn, bid: b.bid }); });
    const draw = (web, note) => results.replaceChildren(
      ...(mine.length || web.length ? [h("ul", { class: "dy-found-l" }, [...mine, ...web].map((r) => h("li", null, h("button", { type: "button", onclick: () => fill(r) },
        h("b", null, r.t), h("span", null, [r.src, r.a, r.p, r.pg ? `${r.pg}쪽` : "", r.lv ? `${r.lv}단계` : ""].filter(Boolean).join(" · ")))))) ] : []),
      note ? h("p", { class: "small muted" }, note) : null);
    draw([], "인터넷에서도 찾는 중…");
    try {
      const web = await searchWeb(s);
      draw(web, mine.length + web.length ? "고르면 아래 칸이 채워져요. 단계는 직접 골라 주세요." : "찾지 못했어요. 아래에 직접 적어 주세요.");
    } catch { draw([], mine.length ? "인터넷 검색은 안 됐어요. 위에서 고르거나 직접 적어 주세요." : "찾지 못했어요. 인터넷 연결을 확인하거나 직접 적어 주세요."); }
  };
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); find(); } });

  const f = h("form", { class: "login-in dy-form", onsubmit: async (e) => { e.preventDefault(); C.setErr(err);
      W.t = title.value.trim(); if (!W.t) { title.focus(); return C.setErr(err, "책 제목을 넣어 주세요."); }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return C.setErr(err, "읽은 날을 골라 주세요.");
      W.d = date.value; W.at = W.at || Date.now();
      try { const saved = await C.busy(f.querySelector("[type=submit]"), () => saveBook(isNew ? null : rec.id, W)); C.closeModal(); done && done();
        if (!quizOffer(saved, isNew)) C.toast(isNew ? `'${W.t}'을(를) 기록했어요` : "고쳤어요"); }
      catch (x) { C.setErr(err, x); } } },
    h("div", { class: "acc-h" }, h("h2", null, isNew ? "읽은 책 기록하기" : "책 기록 고치기"), C.xBtn()),
    isNew && !book ? h("div", { class: "dy-find" }, h("div", { class: "row" }, q, h("button", { type: "button", class: "btn", onclick: find }, "찾기")), results) : null,
    h("div", { class: "small" }, "구분", kinds),
    h("label", { class: "small" }, "책 제목", title), qHint,
    h("div", { class: "dy-grid" }, h("label", { class: "small" }, "지은이", author), h("label", { class: "small" }, "출판사", pub),
      h("label", { class: "small" }, "쪽수", pages), h("label", { class: "small" }, "단계", lvBox)),
    h("div", { class: "small" }, "어떻게 읽었나요", hows),
    h("div", { class: "dy-grid" }, h("label", { class: "small" }, "읽은 날", date), h("div", { class: "small" }, "별점", stars)),
    h("label", { class: "small" }, "메모", memo),
    h("details", { class: "small" }, h("summary", null, "ISBN 적기 (선택)"), isbn),
    err,
    h("div", { class: "row acc-foot" },
      !isNew ? h("button", { type: "button", class: "btn danger", onclick: async () => { if (!confirm(`'${rec.t}' 기록을 지울까요?`)) return;
        try { await delBook(rec.id); C.closeModal(); C.toast("지웠어요"); done && done(); } catch (x) { C.setErr(err, x); } } }, "지우기") : null,
      h("span", { style: "flex:1" }),
      h("button", { type: "button", class: "btn", onclick: C.closeModal }, "취소"), h("button", { type: "submit", class: "btn primary" }, isNew ? "기록하기" : "저장")));
  d.replaceChildren(f);
  setTimeout(() => (isNew && !book ? q : title).focus());
}

// 인터넷 책 찾기: 구글 북스(사이트 키 → 키 없이) → Open Library(영어책). 책 제목·지은이만 보낸다.
async function searchWeb(s) {
  const isb = s.replace(/[^0-9Xx]/g, "");
  const byIsbn = isb.length >= 10 && isb.length === s.replace(/[\s-]/g, "").length;
  const gq = "https://www.googleapis.com/books/v1/volumes?maxResults=8&printType=books&q=" + encodeURIComponent(byIsbn ? "isbn:" + isb : s);
  const cfg = await import("./firebase-config.js").then((m) => m.FIREBASE_CONFIG).catch(() => null);
  const keys = [cfg && cfg.apiKey, ""].filter((k, i, a) => a.indexOf(k) === i);
  for (const k of keys) {
    try {
      const r = await fetch(gq + (k ? "&key=" + encodeURIComponent(k) : ""));
      if (!r.ok) continue;
      const j = await r.json();
      return (j.items || []).map((it) => { const v = it.volumeInfo || {}; const ids = v.industryIdentifiers || []; const id13 = ids.find((x) => x.type === "ISBN_13") || ids[0];
        return { src: "인터넷", t: [v.title, v.subtitle].filter(Boolean).join(" : "), a: (v.authors || []).join(", "), p: v.publisher || "", pg: v.pageCount || 0, isbn: id13 ? id13.identifier : "", kind: v.language === "ko" ? "ko" : v.language ? "en" : "" }; })
        .filter((x) => x.t);
    } catch {}
  }
  const r = await fetch("https://openlibrary.org/search.json?limit=8&fields=title,author_name,publisher,number_of_pages_median,isbn,language&" + (byIsbn ? "isbn=" + isb : "q=" + encodeURIComponent(s)));
  if (!r.ok) throw new Error("search");
  const j = await r.json();
  return (j.docs || []).map((d) => ({ src: "인터넷", t: d.title || "", a: (d.author_name || []).slice(0, 3).join(", "), p: (d.publisher || [])[0] || "", pg: d.number_of_pages_median || 0,
    isbn: (d.isbn || []).find((x) => x.length === 13) || "", kind: /[가-힣]/.test(d.title || "") ? "ko" : "en" })).filter((x) => x.t);
}
