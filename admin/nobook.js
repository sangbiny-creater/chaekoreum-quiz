// 백오피스 '퀴즈 없는 책' 탭: 아이들이 독서기록 › 읽은 책에 직접 기록했는데, 책자람에 퀴즈가 없는 책 모음.
//  모든 사용자의 accounts/*/profiles/*/books 를 모아(관리자만 읽기) 제목으로 묶는다. 아이 이름·계정은 보여 주지 않는다.
//  많이 읽힌 책부터 → 다음에 퀴즈를 만들 책 고르기에 쓴다. 책자람에 들어오면 아이 화면에 '새로 들어옴' 알림이 뜬다.
import * as F from "../fb.js?v=20261204c";
import { collectionGroup } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
const { fs } = F;

let h, toast, app;
const N = { rows: null, at: 0, q: "", kind: "all", loading: false };
export function initNoBook(ctx) { ({ h, toast, app } = ctx); }

const normT = (t) => String(t || "").toLowerCase().replace(/[\s:·.,!?'"()\-]/g, "");
async function getJSON(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(url); return r.json(); }

async function load() {
  N.loading = true;
  try {
    const [stat, liveSnap, qs] = await Promise.all([
      getJSON("../data/books.json").then((d) => d.books || []),
      fs.getDoc(fs.doc(F.db, "site", "index")),
      fs.getDocs(collectionGroup(F.db, "books")),
    ]);
    // 지금 책자람에 공개된 책 (숨긴 책은 '없는 책'으로 본다)
    const live = liveSnap.exists() ? liveSnap.data().books || {} : {};
    const site = new Map(stat.map((b) => [b.id, b]));
    Object.entries(live).forEach(([id, o]) => site.set(id, { ...(site.get(id) || {}), ...o, id }));
    const shown = [...site.values()].filter((b) => !b.hidden);
    const ids = new Set(shown.map((b) => b.id)), titles = new Set(shown.map((b) => normT(b.title)));
    const groups = new Map();
    qs.docs.forEach((d) => {
      const r = d.data(); if (!r || !r.t) return;
      if ((r.bid && ids.has(r.bid)) || titles.has(normT(r.t))) return;
      const k = normT(r.t); if (!k) return;
      const g = groups.get(k) || { t: r.t, a: "", p: "", kind: r.kind || "ko", kids: new Set(), n: 0, last: "", lv: {}, isbn: "" };
      g.n++; g.kids.add(d.ref.parent.parent.path);
      if (!g.a && r.a) g.a = r.a; if (!g.p && r.p) g.p = r.p; if (!g.isbn && r.isbn) g.isbn = r.isbn;
      if (r.lv) g.lv[r.lv] = (g.lv[r.lv] || 0) + 1;
      if ((r.d || "") > g.last) g.last = r.d || "";
      groups.set(k, g);
    });
    N.rows = [...groups.values()].map((g) => ({ ...g, kids: g.kids.size, lv: Object.entries(g.lv).sort((a, b) => b[1] - a[1])[0]?.[0] || "" }))
      .sort((a, b) => b.kids - a.kids || b.last.localeCompare(a.last) || a.t.localeCompare(b.t, "ko"));
    N.at = Date.now();
  } catch (e) { toast(F.errText(e)); N.rows = N.rows || []; }
  N.loading = false;
}

export async function noBookView() {
  if (!N.rows && !N.loading) { app.replaceChildren(h("p", { class: "muted" }, "아이들이 기록한 책을 모으는 중…")); await load(); }
  draw();
}
function draw() {
  const q = normT(N.q);
  const rows = N.rows.filter((r) => (N.kind === "all" || r.kind === N.kind) && (!q || normT(r.t + r.a + r.p).includes(q)));
  const csv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["제목", "지은이", "출판사", "구분", "읽은 아이 수", "기록 수", "많이 고른 단계", "최근 기록일", "ISBN"].map(esc).join(",")]
      .concat(rows.map((r) => [r.t, r.a, r.p, r.kind === "en" ? "영어" : "한글", r.kids, r.n, r.lv, r.last, r.isbn].map(esc).join(",")));
    const a = h("a", { href: URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv" })), download: `퀴즈없는책_${new Date().toISOString().slice(0, 10)}.csv` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const kindBtn = (k, l) => h("button", { type: "button", class: "btn" + (N.kind === k ? " primary" : ""), onclick: () => { N.kind = k; draw(); } }, l);
  const search = h("input", { type: "search", placeholder: "제목·지은이·출판사", value: N.q, oninput: (e) => { N.q = e.target.value; clearTimeout(search.__t); search.__t = setTimeout(() => { draw(); const s = app.querySelector("input[type=search]"); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 250); } });
  app.replaceChildren(
    h("div", { class: "card" },
      h("h2", null, "퀴즈 없는 책 (아이들이 읽었다고 기록한 책)"),
      h("p", { class: "small muted" }, "독서기록 › 읽은 책에 직접 적은 책 중 책자람에 퀴즈가 없는 책이에요. 읽은 아이가 많은 책부터 보여요. 아이 이름·계정은 보이지 않아요. ",
        "이 책을 책자람에 올리면(제목이 같으면) 그 책을 읽은 아이에게 '책자람에 새로 들어왔어요' 알림이 떠요."),
      h("div", { class: "bar" }, kindBtn("all", "전체"), kindBtn("ko", "한글책"), kindBtn("en", "영어책"), search,
        h("span", { style: "flex:1" }),
        h("span", { class: "small muted" }, `${rows.length.toLocaleString("ko-KR")}권 · ${new Date(N.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 기준`),
        h("button", { type: "button", class: "btn", onclick: async () => { N.rows = null; await noBookView(); } }, "새로 불러오기"),
        h("button", { type: "button", class: "btn", disabled: !rows.length, onclick: csv }, "CSV 내려받기")),
      rows.length ? h("div", { class: "tbl-wrap" }, h("table", null,
        h("thead", null, h("tr", null, ["#", "제목", "지은이", "출판사", "구분", "읽은 아이", "기록", "단계", "최근 기록"].map((t) => h("th", null, t)))),
        h("tbody", null, rows.slice(0, 500).map((r, i) => h("tr", null,
          h("td", null, i + 1), h("td", null, h("b", null, r.t)), h("td", null, r.a || "—"), h("td", null, r.p || "—"), h("td", null, r.kind === "en" ? "영어" : "한글"),
          h("td", null, `${r.kids}명`), h("td", null, `${r.n}건`), h("td", null, r.lv ? `${r.lv}단계` : "—"), h("td", null, r.last || "—"))))))
        : h("p", { class: "muted" }, N.rows.length ? "조건에 맞는 책이 없어요." : "아직 아이들이 직접 기록한, 퀴즈 없는 책이 없어요."),
      rows.length > 500 ? h("p", { class: "small muted" }, "앞의 500권만 보여요. 전체는 CSV로 내려받아 주세요.") : null));
}
