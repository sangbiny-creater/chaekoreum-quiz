// 백오피스 '도서 신청' 탭: 사이트의 도서 신청 팝업(app.js openBookRequest)으로 들어온 신청 모음.
//  모든 계정의 accounts/*/requests 를 모아(관리자만 읽기) 같은 제목끼리 묶는다. 문서 이름 = 띄어쓰기·부호를 뺀 제목.
//  누가 신청했는지는 보여 주지 않고 신청한 계정 수만 보여 준다. 상태를 바꾸면 묶인 신청이 모두 바뀐다.
import * as F from "../fb.js?v=20261204c";
import { collectionGroup } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
const { fs } = F;

let h, toast, fmtD, ms, app;
const STATUS = { new: "새 신청", done: "등록 완료", hold: "보류" };
const R = { rows: null, filter: "new" };
export function initRequests(ctx) { ({ h, toast, fmtD, ms, app } = ctx); }

async function load() {
  const qs = await fs.getDocs(collectionGroup(F.db, "requests"));
  const groups = new Map();
  qs.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() })).sort((a, b) => ms(b.at) - ms(a.at)).forEach((r) => {
    const g = groups.get(r.id) || { t: r.t, a: "", p: "", memos: [], refs: [], at: r.at, status: r.status };
    g.refs.push(r.ref);
    g.a = g.a || r.a; g.p = g.p || r.p;
    if (r.memo) g.memos.push(r.memo);
    if (r.status === "new") g.status = "new";   // 처리한 책을 다른 사람이 또 신청하면 다시 '새 신청'
    groups.set(r.id, g);
  });
  R.rows = [...groups.values()].sort((a, b) => b.refs.length - a.refs.length || ms(b.at) - ms(a.at));
}

// 탭을 열 때마다 새로 읽는다
export async function requestsView() {
  app.replaceChildren(h("p", { class: "muted" }, "도서 신청을 불러오는 중…"));
  const mine = app.firstChild;   // 읽는 사이 다른 탭으로 옮겼으면 그 화면을 덮지 않는다
  try { await load(); } catch (e) {
    if (mine.isConnected) app.replaceChildren(h("p", { class: "center", style: "color:var(--bad)" }, F.errText(e)));
    return;
  }
  if (mine.isConnected) draw();
}

async function setStatus(g, status, sel) {
  sel.disabled = true;
  try {
    for (let i = 0; i < g.refs.length; i += 400) {
      const b = fs.writeBatch(F.db);
      g.refs.slice(i, i + 400).forEach((ref) => b.update(ref, { status }));
      await b.commit();
    }
    g.status = status; toast(`'${g.t}' → ${STATUS[status]}`);
  } catch (e) { toast(F.errText(e)); }
  if (sel.isConnected) draw();
}

function draw() {
  const rows = R.rows.filter((g) => R.filter === "all" || g.status === R.filter);
  const count = (k) => k === "all" ? R.rows.length : R.rows.filter((g) => g.status === k).length;
  app.replaceChildren(h("div", { class: "card" },
    h("h2", null, "도서 신청"),
    h("p", { class: "small muted" }, "사이트의 '도서 신청'으로 들어온 책이에요. 제목이 같은 신청은 한 줄로 묶고, 신청이 많은 책부터 보여요."),
    h("div", { class: "bar" },
      Object.entries({ ...STATUS, all: "전체" }).map(([k, l]) => h("button", { type: "button", class: "btn" + (R.filter === k ? " primary" : ""), onclick: () => { R.filter = k; draw(); } }, `${l} ${count(k)}`)),
      h("span", { style: "flex:1" }),
      h("button", { type: "button", class: "btn", onclick: requestsView }, "새로 불러오기")),
    rows.length ? h("div", { class: "tbl-wrap" }, h("table", { class: "rq" },
      h("thead", null, h("tr", null, ["제목", "지은이", "출판사", "신청 수", "하고 싶은 말", "최근 신청일", "상태"].map((t) => h("th", null, t)))),
      h("tbody", null, rows.map((g) => h("tr", null,
        h("td", { class: "wrap" }, h("b", null, g.t)), h("td", null, g.a || "—"), h("td", null, g.p || "—"), h("td", null, `${g.refs.length}명`),
        h("td", { class: "wrap" }, g.memos.length ? g.memos.map((m) => h("p", null, m)) : "—"), h("td", null, fmtD(g.at)),
        h("td", null, h("select", { "aria-label": `${g.t} 상태`, onchange: (e) => setStatus(g, e.target.value, e.target) },
          Object.entries(STATUS).map(([k, l]) => h("option", { value: k, selected: g.status === k }, l)))))))))
      : h("p", { class: "muted" }, R.filter === "new" ? "새로 들어온 신청이 없어요." : "여기에 해당하는 신청이 없어요.")));
}
