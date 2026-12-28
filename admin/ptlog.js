// 백오피스 회원 상세 › 사용자별 '포인트 받은 이력'
//  포인트 내역은 푼 기록(plays)에 함께 남는다: pt(받은 P), ptd(챕터별 계산·보너스·하루 한도), ptTotal(받은 뒤 누적).
//  ptd·ptTotal 이 없는 예전 판은 points.js applyPlay 를 같은 순서로 다시 돌려 사유를 짐작하고, 점수는 저장된 pt 를 그대로 쓴다.
//  pt 도 없는 판(포인트 제도 전)은 0P, 소급 지급(pts.retro)은 따로 한 줄. 마지막에 저장된 누적과 다르면 '기록 없는 차이' 한 줄.
import * as PT from "../points.js?v=20261220b";

const fmtP = (n) => (n > 0 ? "+" : "") + (n || 0).toLocaleString("ko-KR") + "P";
const when = (t) => new Date(t).toLocaleString("ko-KR", { year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

// 챕터 계산 한 줄 [장, 정답률, 시도 차례, 계산 P] 들을 사람이 읽는 말로
function linesText(lines) {
  const g = { 1: [], 2: [], 3: [] };
  for (const [no, pct, tries, p] of lines) g[Math.min(3, tries)].push({ no, pct, p });
  const out = [];
  if (g[1].length) { const s = g[1].reduce((a, x) => a + x.p, 0); const low = g[1].filter((x) => !x.p).length;
    out.push(`첫 시도 ${g[1].length}장 ${fmtP(s)}${low ? ` (정답률 70% 미만 ${low}장은 0P)` : ""}`); }
  if (g[2].length) out.push(`2번째 시도 ${g[2].length}장 ${fmtP(g[2].reduce((a, x) => a + x.p, 0))}`);
  if (g[3].length) out.push(`3번째 이상 ${g[3].length}장 0P`);
  return out.join(" · ");
}

// 사용자 한 명의 이력 줄 만들기. plays = 그 사용자의 모든 판, pts = 프로필의 pts
export function buildHistory(plays, ptsRaw) {
  const pts = PT.normPts(ptsRaw), retro = ptsRaw && ptsRaw.retro;
  const sim = PT.emptyPts(), rows = [];
  let sum = 0, retroDone = !(retro && retro.at);
  const addRetro = () => {
    if (retroDone) return; retroDone = true;
    const d = (retro.after || 0) - (retro.before || 0); sum += d;
    rows.push({ at: retro.at, why: `예전 기록 소급 지급 (${(retro.before || 0).toLocaleString("ko-KR")}P → ${(retro.after || 0).toLocaleString("ko-KR")}P)`, p: d, sum, kind: "retro" });
  };
  // 관리자가 직접 넣은 포인트: pts.adj = [{at, p, why}]
  const adj = (ptsRaw && Array.isArray(ptsRaw.adj) ? ptsRaw.adj : []).map((x) => ({ ...x, adj: true }));
  for (const pl of [...plays, ...adj].sort((a, b) => (a.at || 0) - (b.at || 0))) {
    if (!retroDone && pl.at > retro.at) addRetro();
    if (pl.adj) { sum += pl.p || 0; rows.push({ at: pl.at, why: "관리자 지급", note: pl.why || "", p: pl.p || 0, sum, kind: "retro" }); continue; }
    const title = pl.title || pl.bookId, q = `${pl.total || 0}문제 ${pl.score || 0}개 맞힘`;
    if (pl.pt == null) {
      rows.push({ at: pl.at, why: `${title} · ${q}`, note: retro && retro.at && pl.at < retro.at ? "포인트 제도 전 풀이 — 소급 지급에 포함" : "포인트 제도 전 풀이 (소급 지급 안 받음)", p: 0, sum, kind: "old" });
      continue;
    }
    // 사유: 새 기록은 저장된 ptd, 예전 기록은 같은 계산을 다시 돌려 짐작
    let d = pl.ptd, guess = false;
    const r = PT.applyPlay(sim, pl.bookId, pl.chs || {}, pl.at || 0);
    if (d) d = { ...d, l: (d.l || []).map((x) => (Array.isArray(x) ? x : [x.no, x.pct, x.tries, x.p])) };   // 저장은 객체로 (Firestore 는 배열 안의 배열을 못 받음)
    else { guess = true; d = { l: r.lines.map((x) => [x.no, x.pct, x.tries, x.p]), b: r.bonus ? r.bonus.p : 0, bd: r.bonus ? r.bonus.days : 0, raw: r.raw, cap: r.capped, short: r.short, asked: r.asked }; }
    const why = [];
    if (d.short) why.push(`${d.asked || pl.total}문제만 풀어서 포인트 계산 안 함 (${PT.POLICY.minQ}문제 이상)`);
    else {
      const lt = linesText(d.l || []); if (lt) why.push(lt);
      if (d.b) why.push(`꾸준함 ${d.bd}일째 +${d.b}P`);
      const want = (d.raw || 0) + (d.b || 0);
      if (d.cap || pl.pt < want) why.push(`하루 한도(그때 300P)에 걸려 ${(want - pl.pt).toLocaleString("ko-KR")}P 못 받음`);
      // 한도에 걸린 첫 시도는 못 받은 채로 '첫 시도'가 써 버린다 (points.js applyPlay)
      const lost = (d.l || []).filter((x) => x[2] === 1 && x[3] > 0).length;
      if ((d.cap || pl.pt < want) && lost) why.push(`※ 한도로 깎인 만큼도 첫 시도 ${lost}장을 다 받은 것으로 셈 — 다시 풀어도 그 몫은 못 받음`);
    }
    if (guess && r.gained !== pl.pt) why.push("(자세한 내역은 다시 계산한 짐작)");
    sum += pl.pt;
    rows.push({ at: pl.at, why: `${title} · ${q}`, note: why.join(" · "), p: pl.pt, sum, kind: pl.pt ? "got" : "zero", saved: pl.ptTotal });
  }
  addRetro();
  const diff = pts.total - sum;
  if (diff) rows.push({ at: null, why: "기록 없는 차이", note: `저장된 누적 ${pts.total.toLocaleString("ko-KR")}P와 이력 합계 ${sum.toLocaleString("ko-KR")}P의 차이 (콘솔에서 직접 넣는 등 풀이 밖에서 바뀐 포인트)`, p: diff, sum: pts.total, kind: "diff" });
  return { rows, total: pts.total, spent: pts.spent };
}

// 프로필 한 명의 접이식 이력 상자. load() = 그 사용자의 plays 를 불러오는 함수
export function historyBox(h, p, load) {
  const body = h("div", { class: "ptl-body" }, h("p", { class: "small muted" }, "불러오는 중…"));
  const box = h("details", { class: "ptl" }, h("summary", null, "포인트 받은 이력"), body);
  let done = false;
  box.addEventListener("toggle", async () => {
    if (!box.open || done) return; done = true;
    let plays;
    try { plays = await load(); } catch (e) { done = false; return body.replaceChildren(h("p", { class: "small", style: "color:var(--bad)" }, String(e.message || e))); }
    const { rows, total, spent } = buildHistory(plays, p.pts);
    const got = rows.filter((r) => r.kind === "got").length;
    body.replaceChildren(
      h("p", { class: "small muted" }, `받은 포인트 누적 ${total.toLocaleString("ko-KR")}P · 가게에서 쓴 ${spent.toLocaleString("ko-KR")}P · 포인트를 받은 판 ${got}번 (최근 것이 위)`),
      h("div", { class: "tbl-wrap ptl-wrap" }, h("table", { class: "ptl-tbl" },
        h("thead", null, h("tr", null, ["날짜", "사유", "점수", "누적"].map((t) => h("th", null, t)))),
        h("tbody", null, rows.slice().reverse().map((r) => h("tr", { class: "k-" + r.kind },
          h("td", null, r.at ? when(r.at) : "—"),
          h("td", { class: "why" }, h("b", null, r.why), r.note ? h("span", { class: "small muted" }, r.note) : null),
          h("td", { class: "num" }, fmtP(r.p)),
          h("td", { class: "num" }, (r.sum || 0).toLocaleString("ko-KR") + "P")))))));
  });
  return box;
}
