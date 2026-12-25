// 책자람 백오피스: 회원 · 약관 · 도서(문제 손보기) · 기준(포인트·출제)
import * as F from "../fb.js?v=20261204c";
import { LEGAL_KEYS, LEGAL_LABEL, LEGAL_DEFAULTS } from "./legal-defaults.js";
import { initBooks, booksView } from "./books.js?v=20261220v";
import { initRoom, roomAdminView } from "./room.js?v=20261220w";
import { initNoBook, noBookView } from "./nobook.js?v=20261218a";
import { initRequests, requestsView } from "./requests.js?v=20261225a";
import * as PT from "../points.js?v=20261220b";
import { historyBox } from "./ptlog.js?v=20261220e";
import { POINT_RULES, QUIZ_GUIDE_LEAD, QUIZ_GUIDE, QUIZ_RULES, PICK_RULES } from "./guide.js?v=20261220v";
const { fs } = F;
const app = document.getElementById("app");
const S = { tab: "members", accounts: null, sel: null, q: "", filter: "all", legal: {} };

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c instanceof Node ? c : document.createTextNode(String(c))); }
  return el;
}
let tt;
function toast(m) { let t = document.querySelector(".toast"); if (!t) { t = h("div", { class: "toast" }); document.body.append(t); } t.textContent = m; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2000); }
const ms = (t) => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : 0);
const fmt = (t) => ms(t) ? new Date(ms(t)).toLocaleString("ko-KR", { year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const fmtD = (t) => ms(t) ? new Date(ms(t)).toLocaleDateString("ko-KR", { year: "2-digit", month: "2-digit", day: "2-digit" }) : "—";

/* ---------- 로그인 · 관리자 확인 ---------- */
async function isAdmin(u) {
  if (!u || !u.email) return false;
  try { return (await fs.getDoc(fs.doc(F.db, "admins", u.email))).exists(); } catch { return false; }
}
function loginView(msg) {
  document.getElementById("tabs").hidden = true;
  document.getElementById("who").replaceChildren();
  app.replaceChildren(h("div", { class: "card login" },
    h("h2", null, "책자람 백오피스"),
    h("p", { class: "muted" }, "관리자로 등록된 구글 계정으로 로그인하세요."),
    msg ? h("p", { style: "color:var(--bad)" }, msg) : null,
    F.READY ? h("button", { class: "btn primary", type: "button", onclick: async () => { try { await F.signInGoogleRedirect(); } catch (e) { loginView(F.errText(e)); } } }, "Google로 로그인")
      : h("p", { class: "muted" }, "Firebase 프로젝트를 아직 연결하지 않았어요 (firebase-config.js).")));
}
F.onAuth(async (u) => {
  if (!u) return loginView();
  if (!(await isAdmin(u))) { await F.logout(); return loginView(`${u.email} 은(는) 관리자가 아니에요.`); }
  document.getElementById("tabs").hidden = false;
  document.getElementById("who").replaceChildren(h("span", null, u.email), h("button", { class: "btn", type: "button", onclick: () => F.logout() }, "로그아웃"));
  render();
});
document.getElementById("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]"); if (!b) return;
  S.tab = b.dataset.tab;
  history.replaceState(null, "", "#" + S.tab);
  document.querySelectorAll("#tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  render();
});
function render() { return S.tab === "legal" ? legalView() : S.tab === "books" ? booksView() : S.tab === "guide" ? guideView() : S.tab === "room" ? roomAdminView() : S.tab === "nobook" ? noBookView() : S.tab === "requests" ? requestsView() : membersView(); }
initBooks({ h, toast, fmt, app });
initRoom({ h, toast, app });
initNoBook({ h, toast, app });
initRequests({ h, toast, fmtD, ms, app });
// 주소 끝 #books · #guide 로 바로 그 탭 열기 (Claude가 동기화할 때 #books 로 연다)
{ const t = location.hash.replace("#", ""); if (["members", "legal", "books", "guide", "room", "nobook", "requests"].includes(t)) { S.tab = t; document.querySelectorAll("#tabs button").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.tab === t))); } }

/* ---------- 기준: 포인트 · 문제 만들기 ---------- */
function ruleList(secs) {
  return secs.map((sec) => h("div", { class: "rule" }, h("h3", null, sec.h), h("ul", null, sec.items.map((t) => h("li", null, t)))));
}
function guideView() {
  app.replaceChildren(
    h("div", { class: "note" }, "아이들이 받는 포인트·별 기준과, 도서DB에서 문제를 만들 때 지키는 기준이에요. 문제 기준은 도서DB의 ‘문제낼 때 주의할 점’과 같은 내용이고, 도서DB에서 바뀌면 Claude가 여기도 같이 맞춰요."),
    h("div", { class: "guide-grid" },
      h("section", { class: "card" }, h("h2", null, "포인트 · 별 · 문제 고르기 · 단계 · 레벨 기준"), ruleList(POINT_RULES)),
      h("section", { class: "card" }, h("h2", null, "문제 만드는 기준"), h("p", { class: "lead" }, QUIZ_GUIDE_LEAD), ruleList(QUIZ_GUIDE), ruleList(QUIZ_RULES))),
    h("section", { class: "card" }, h("h2", null, "추천 도서 노출 기준"), ruleList(PICK_RULES)));
}

/* ---------- 회원 ---------- */
async function loadAccounts() {
  const qs = await fs.getDocs(fs.query(fs.collection(F.db, "accounts"), fs.orderBy("createdAt", "desc"), fs.limit(1000)));
  S.accounts = qs.docs.map((d) => ({ uid: d.id, ...d.data() }));
}
async function membersView(reload) {
  if (!S.accounts || reload) {
    app.replaceChildren(h("p", { class: "muted center" }, "회원 목록을 불러오는 중…"));
    try { await loadAccounts(); } catch (e) { return app.replaceChildren(h("p", { class: "center", style: "color:var(--bad)" }, F.errText(e))); }
  }
  const all = S.accounts;
  const day = Date.now() - 864e5, week = Date.now() - 7 * 864e5;
  const q = S.q.trim().toLowerCase();
  const list = all.filter((a) => (!q || (a.email || "").toLowerCase().includes(q) || a.uid.includes(q))
    && (S.filter === "all" || (S.filter === "blocked" ? a.status === "blocked" : a.provider === S.filter)));
  const tbody = h("tbody", null, list.map((a) => h("tr", { class: S.sel === a.uid ? "sel" : null, onclick: () => { S.sel = a.uid; membersView(); } },
    h("td", null, a.email || "—"),
    h("td", null, h("span", { class: "pill" + (a.provider === "google" ? " g" : "") }, a.provider === "google" ? "구글" : "이메일")),
    h("td", null, fmtD(a.createdAt)),
    h("td", null, fmt(a.lastLoginAt)),
    h("td", null, a.status === "blocked" ? h("span", { class: "pill bad" }, "정지") : h("span", { class: "pill" }, "정상")))));
  const detail = h("div", { class: "card detail" }, S.sel ? h("p", { class: "muted" }, "불러오는 중…") : h("p", { class: "muted" }, "왼쪽 목록에서 회원을 누르면 사용자와 기록을 볼 수 있어요."));
  app.replaceChildren(
    h("div", { class: "stats" },
      h("div", { class: "stat" }, h("small", null, "전체 회원"), h("b", null, all.length)),
      h("div", { class: "stat" }, h("small", null, "오늘 접속"), h("b", null, all.filter((a) => ms(a.lastLoginAt) > day).length)),
      h("div", { class: "stat" }, h("small", null, "최근 7일 가입"), h("b", null, all.filter((a) => ms(a.createdAt) > week).length)),
      h("div", { class: "stat" }, h("small", null, "이용 정지"), h("b", null, all.filter((a) => a.status === "blocked").length))),
    h("div", { class: "split" },
      h("div", { class: "card" },
        h("div", { class: "bar" },
          h("input", { type: "search", placeholder: "이메일 또는 UID 검색", value: S.q, oninput: (e) => { S.q = e.target.value; clearTimeout(S.qt); S.qt = setTimeout(() => { membersView(); const i = app.querySelector(".bar input"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } }),
          h("select", { onchange: (e) => { S.filter = e.target.value; membersView(); } },
            [["all", "전체"], ["email", "이메일 가입"], ["google", "구글 가입"], ["blocked", "정지"]].map(([v, l]) => h("option", { value: v, selected: S.filter === v }, l))),
          h("button", { class: "btn", type: "button", onclick: () => membersView(true) }, "새로고침")),
        h("p", { class: "small muted" }, `${list.length}명`),
        h("div", { class: "tbl-wrap" }, h("table", null,
          h("thead", null, h("tr", null, ["아이디(이메일)", "가입 방법", "가입일", "마지막 접속", "상태"].map((t) => h("th", null, t)))), tbody))),
      detail));
  if (S.sel) memberDetail(all.find((a) => a.uid === S.sel), detail);
}
async function memberDetail(a, box) {
  if (!a) return box.replaceChildren(h("p", { class: "muted" }, "회원을 찾을 수 없어요."));
  let profiles = [];
  try { profiles = (await fs.getDocs(fs.collection(F.db, "accounts", a.uid, "profiles"))).docs.map((d) => ({ id: d.id, ...d.data() })).sort((x, y) => x.id.localeCompare(y.id)); }
  catch (e) { return box.replaceChildren(h("p", { style: "color:var(--bad)" }, F.errText(e))); }
  const agreed = a.agreed || {};
  const blocked = a.status === "blocked";
  box.replaceChildren(
    h("h2", null, a.email || a.uid),
    h("dl", null,
      h("dt", null, "UID"), h("dd", { class: "small" }, a.uid),
      h("dt", null, "가입 방법"), h("dd", null, a.provider === "google" ? "구글" : "이메일"),
      h("dt", null, "가입일"), h("dd", null, fmt(a.createdAt)),
      h("dt", null, "마지막 접속"), h("dd", null, fmt(a.lastLoginAt)),
      h("dt", null, "약관 동의"), h("dd", null, `이용약관 v${agreed.terms || "-"} · 수집 동의 v${agreed.consent || "-"} · 처리방침 v${agreed.privacy || "-"}`, h("br"), h("span", { class: "small muted" }, fmt(agreed.at))),
      h("dt", null, "상태"), h("dd", null, blocked ? h("span", { class: "pill bad" }, "이용 정지") : h("span", { class: "pill" }, "정상"), a.statusNote ? h("span", { class: "small muted" }, ` ${a.statusNote}`) : null)),
    h("h2", null, `사용자 ${profiles.length}명`),
    h("div", null, profiles.length ? profiles.map((p) => {
      const st = p.stats || {}; const pt = PT.normPts(p.pts); const pts = `${PT.balanceOf(pt).toLocaleString("ko-KR")}P (모은 ${pt.total.toLocaleString("ko-KR")}P · 쓴 ${pt.spent.toLocaleString("ko-KR")}P) · 산 물건 ${Object.values(p.inv || {}).reduce((s, n) => s + n, 0)}개`;
      const img = h("img", { alt: "" }); img.src = `../img/avatar/avatar_${String(p.avatar || 1).padStart(2, "0")}.webp`;
      const plays = async () => (await fs.getDocs(fs.collection(F.db, "accounts", a.uid, "profiles", p.id, "plays"))).docs.map((d) => d.data());
      return h("div", { class: "pf-wrap" }, h("div", { class: "pf" }, img, h("div", null, h("b", null, p.name),
        h("span", { class: "small muted" }, `푼 횟수 ${st.plays || 0}번 · 정답률 ${st.total ? Math.round(st.right / st.total * 100) : 0}% · ${pts} · 즐겨찾기 ${(p.favs || []).length}권 · 마지막 ${fmt(p.lastAt)}`))),
        givePoints(a, p), historyBox(h, p, plays));
    }) : h("p", { class: "muted small" }, "아직 사용자를 만들지 않았어요 (가입 도중).")),
    h("div", { class: "bar", style: "margin-top:14px" },
      h("button", { class: "btn" + (blocked ? "" : " danger"), type: "button", onclick: async (e) => {
        const note = blocked ? "" : prompt("정지 이유 (회원에게는 보이지 않아요)", "") ;
        if (!blocked && note === null) return;
        if (!confirm(blocked ? "이용 정지를 풀까요?" : `${a.email} 계정을 이용 정지할까요? 로그인하면 바로 로그아웃돼요.`)) return;
        e.currentTarget.disabled = true;
        try {
          const patch = { status: blocked ? "active" : "blocked", statusNote: note || "", statusAt: Date.now() };
          await fs.updateDoc(fs.doc(F.db, "accounts", a.uid), patch);
          Object.assign(a, patch); toast(blocked ? "정지를 풀었어요" : "이용 정지했어요"); membersView();
        } catch (x) { toast(F.errText(x)); e.currentTarget.disabled = false; }
      } }, blocked ? "정지 풀기" : "이용 정지")),
    h("p", { class: "small muted" }, "회원 탈퇴(계정·기록 삭제)는 회원이 책자람 '계정 설정'에서 직접 해요. 직접 지워 달라는 요청은 Firebase 콘솔(Authentication · Firestore)에서 처리하세요."));
}

// 사용자에게 포인트 주기 (빼려면 음수). 저장 직전 서버 값을 다시 읽어 더하고, pts.adj 에 남겨 '포인트 받은 이력'에 '관리자 지급'으로 보인다
function givePoints(a, p) {
  const amt = h("input", { type: "number", step: "10", placeholder: "예: 500", style: "flex:0 0 110px;min-width:0" });
  const why = h("input", { type: "text", placeholder: "사유 (아이 이력에 남아요)", maxlength: "80", style: "flex:1;min-width:140px" });
  const go = async (e) => {
    const n = parseInt(amt.value, 10), note = why.value.trim();
    if (!n) return toast("줄 포인트를 숫자로 적어 주세요 (빼려면 -100 처럼)");
    if (!note) return toast("사유를 적어 주세요");
    if (!confirm(`${p.name}에게 ${n > 0 ? n.toLocaleString("ko-KR") + "P를 줄까요" : (-n).toLocaleString("ko-KR") + "P를 뺄까요"}?\n사유: ${note}`)) return;
    e.currentTarget.disabled = true;
    try {
      const ref = fs.doc(F.db, "accounts", a.uid, "profiles", p.id);
      const snap = await fs.getDoc(ref), pts = PT.normPts(snap.exists() ? snap.data().pts : null);
      if (pts.total + n < pts.spent) throw new Error(`이미 쓴 포인트(${pts.spent.toLocaleString("ko-KR")}P)보다 적게 만들 수는 없어요`);
      pts.total += n; pts.adj = [...(Array.isArray(pts.adj) ? pts.adj : []), { at: Date.now(), p: n, why: note }];
      await fs.updateDoc(ref, { pts });
      toast(`${p.name}: 남은 포인트 ${PT.balanceOf(pts).toLocaleString("ko-KR")}P`); membersView();
    } catch (x) { toast(F.errText(x)); e.currentTarget.disabled = false; }
  };
  return h("div", { class: "bar pt-give" }, h("span", { class: "small muted" }, "포인트 주기"), amt, h("span", { class: "small" }, "P"), why,
    h("button", { class: "btn primary", type: "button", onclick: go }, "주기"));
}

/* ---------- 약관 ---------- */
async function legalView() {
  app.replaceChildren(h("p", { class: "muted center" }, "약관을 불러오는 중…"));
  try {
    await Promise.all(LEGAL_KEYS.map(async (k) => {
      const s = await fs.getDoc(fs.doc(F.db, "legal", k));
      const hist = await fs.getDocs(fs.query(fs.collection(F.db, "legal", k, "history"), fs.orderBy("version", "desc"), fs.limit(20)));
      S.legal[k] = { cur: s.exists() ? s.data() : null, hist: hist.docs.map((d) => d.data()) };
    }));
  } catch (e) { return app.replaceChildren(h("p", { class: "center", style: "color:var(--bad)" }, F.errText(e))); }
  app.replaceChildren(
    h("div", { class: "note" }, "여기서 저장하면 책자람 가입 화면과 ", h("a", { href: "../#terms", target: "_blank" }, "이용약관"), " · ", h("a", { href: "../#privacy", target: "_blank" }, "개인정보 처리방침"),
      " 화면에 바로 반영돼요. 저장할 때마다 새 버전이 되고, 예전 버전은 아래 '버전 기록'에 남아요. 회원에게 불리하게 바뀐 경우 '다시 동의 받기'를 켜면 회원이 다음에 로그인할 때 다시 동의해야 해요."),
    h("div", { class: "legal-grid" }, LEGAL_KEYS.map(legalCard)));
}
function legalCard(k) {
  const L = S.legal[k], cur = L.cur;
  const title = h("input", { type: "text", value: cur ? cur.title : LEGAL_DEFAULTS[k].title });
  const body = h("textarea", null); body.value = cur ? cur.body : "";
  const re = k === "privacy" ? null : h("input", { type: "checkbox" });
  const view = h("div");
  return h("section", { class: "card" },
    h("div", { class: "lg-head" }, h("h2", null, LEGAL_LABEL[k]),
      cur ? h("span", { class: "pill" }, `v${cur.version} · ${fmt(cur.updatedAt)}`) : h("span", { class: "pill bad" }, "아직 없음"),
      cur && cur.reconsent ? h("span", { class: "pill bad" }, "다시 동의 받는 중") : null,
      !cur ? h("button", { class: "btn", type: "button", onclick: () => { title.value = LEGAL_DEFAULTS[k].title; body.value = LEGAL_DEFAULTS[k].body; } }, "기본 문안 넣기") : null),
    h("label", { class: "f" }, "제목", title),
    h("label", { class: "f" }, "내용", body),
    re ? h("label", { class: "chk" }, re, "이번 버전은 회원에게 다시 동의 받기") : null,
    h("div", { class: "bar", style: "margin-top:12px" },
      h("button", { class: "btn primary", type: "button", onclick: async (e) => {
        if (!body.value.trim() || !title.value.trim()) return toast("제목과 내용을 넣어 주세요");
        if (cur && cur.title === title.value.trim() && cur.body === body.value) return toast("바뀐 내용이 없어요");
        const v = (cur ? cur.version : 0) + 1;
        if (!confirm(`${LEGAL_LABEL[k]} v${v}로 저장할까요?${re && re.checked ? "\n회원들이 다음 로그인 때 다시 동의해야 해요." : ""}`)) return;
        e.currentTarget.disabled = true;
        try {
          const data = { title: title.value.trim(), body: body.value, version: v, updatedAt: Date.now(), updatedBy: F.auth.currentUser.email, reconsent: !!(re && re.checked) };
          const b = fs.writeBatch(F.db);
          b.set(fs.doc(F.db, "legal", k), data);
          b.set(fs.doc(F.db, "legal", k, "history", "v" + v), data);
          await b.commit();
          toast(`v${v}로 저장했어요`); legalView();
        } catch (x) { toast(F.errText(x)); e.currentTarget.disabled = false; }
      } }, cur ? "새 버전으로 저장" : "첫 버전 저장")),
    L.hist.length ? [h("h3", { class: "small muted", style: "margin:14px 0 0" }, "버전 기록"),
      h("ul", { class: "hist" }, L.hist.map((x) => h("li", null, h("b", null, `v${x.version}`), h("span", { class: "when" }, `${fmt(x.updatedAt)} · ${x.updatedBy || ""}`), x.reconsent ? h("span", { class: "pill bad" }, "다시 동의") : null,
        h("button", { class: "btn", type: "button", style: "margin-left:auto;padding:3px 10px", onclick: () => view.replaceChildren(h("pre", { class: "view" }, `${x.title}\n\n${x.body}`)) }, "보기")))), view] : null);
}
