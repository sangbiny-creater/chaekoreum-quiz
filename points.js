// 책자람 포인트 · 방 크기 정책 (사이트 app.js · 백오피스 admin 공용)
//  정책 숫자는 아래 POLICY 한 곳에만 둔다. 바꾸면 index.html·admin/index.html 의 ?v= 도 올리고, 백오피스 기준 탭(admin/guide.js) 문구도 맞춘다.
//  사용자 문서(accounts/{uid}/profiles/{pid})의 pts 필드 하나에 모두 저장:
//   pts = { total: 받은 포인트 합, spent: 가게에서 쓴 포인트(되판 값은 뺌) — 남은 포인트 = total − spent,
//           ch: { 책id: { 장번호: [푼 횟수, 첫 시도에 받은 P] } },
//           day: { "2026-12-13": 그날 받은 P },   (최근 14일만)
//           streak: { d: "마지막으로 푼 날", n: 연속 일수 },
//           retro: { at, before, after } }        (예전 기록 소급 지급 표시)
export const POLICY = {
  // 한 판에 이만큼 이상 풀었을 때만 포인트를 계산한다. 적게 푼 판은 포인트도, 시도 횟수도, 꾸준함 기록도 없음
  minQ: 10,
  // 챕터 첫 시도 정답률(10% 단위 내림) → 포인트. 위에서부터 처음 맞는 줄
  firstTry: [[100, 25], [90, 20], [80, 15], [70, 10]],
  // 두 번째 시도 = (이번 정답률을 첫 시도에서 받았다면 받았을 P) − (첫 시도에 실제로 받은 P) − 5, 0보다 작으면 0
  secondPenalty: 5,
  // 꾸준함 보너스: 하루에 1챕터 이상 풀면 그날을 연속 기록으로 셈. [연속 일수, P]
  //  repeat 일마다 다시 셈 (7이면 3일째 +10, 7일째 +30, 10일째 +10, 14일째 +30 …). 0이면 한 번씩만
  streak: { bonus: [[3, 10], [7, 30]], repeat: 7 },
  // 하루에 받을 수 있는 포인트 (보너스 포함). 0 = 한도 없음 (2026-12-20 사용자 결정으로 없앰, 예전엔 300)
  dailyMax: 0,
  // 읽은 책: 그 책에서 문제를 minQ개 이상 풀고 정답률 minPct% 이상 (아래 readBooks 참고)
  readRule: { minQ: 10, minPct: 60 },
  // 방 크기: [읽은 책 수, 한 변 칸 수]
  roomSizes: [[0, 6], [10, 7], [30, 8], [50, 9], [75, 10], [100, 11], [140, 12]],   // 2026-12-20: 처음 4×4 → 6×6, 단계마다 한 칸씩 그대로
};

/* ---------- 정답률 → 포인트 ---------- */
export const pctFloor = (right, asked) => asked ? Math.floor((right * 10) / asked + 1e-9) * 10 : 0;
export function firstTryPts(pct) { for (const [min, p] of POLICY.firstTry) if (pct >= min) return p; return 0; }

/* ---------- 날짜 (기기 시각 기준, 한국이면 한국 날짜) ---------- */
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const prevDay = (t) => { const d = new Date(t); d.setDate(d.getDate() - 1); return dayKey(d.getTime()); };
function streakBonus(n) {
  const { bonus, repeat } = POLICY.streak;
  const k = repeat > 0 ? ((n - 1) % repeat) + 1 : n;
  const hit = bonus.find(([days]) => days === k);
  return hit ? hit[1] : 0;
}

export const emptyPts = () => ({ total: 0, spent: 0, ch: {}, day: {}, streak: { d: "", n: 0 } });
export const balanceOf = (st) => Math.max(0, ((st && st.total) || 0) - ((st && st.spent) || 0));
export function normPts(v) {
  const s = v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : {};
  return { ...emptyPts(), ...s, ch: s.ch || {}, day: s.day || {}, streak: s.streak || { d: "", n: 0 }, total: s.total || 0, spent: s.spent || 0 };
}

// 한 판(틀린 문제 다시 풀기 제외)을 포인트 상태 st 에 더한다. st 를 바로 고친다.
//  chs = { 장번호: [맞힌 수, 낸 문제 수] }, at = 푼 시각(ms)
//  돌려주는 값: { gained, lines:[{no,pct,tries,p}], bonus:{days,p}|null, capped, short(문제가 minQ개보다 적어서 계산 안 함) }
export function applyPlay(st, bookId, chs, at) {
  const asked = Object.values(chs || {}).reduce((s, v) => s + ((v && v[1]) || 0), 0);
  if (asked < POLICY.minQ) return { gained: 0, raw: 0, lines: [], bonus: null, capped: false, short: true, asked };
  const book = st.ch[bookId] || (st.ch[bookId] = {});
  const lines = []; let raw = 0;
  for (const [no, v] of Object.entries(chs || {})) {
    const [right, asked] = v || [0, 0]; if (!asked) continue;
    const rec = Array.isArray(book[no]) ? book[no].slice() : [0, 0];
    const tries = rec[0] + 1, pct = pctFloor(right, asked);
    let p = 0;
    if (tries === 1) { p = firstTryPts(pct); rec[1] = p; }
    else if (tries === 2) p = Math.max(0, firstTryPts(pct) - (rec[1] || 0) - POLICY.secondPenalty);
    rec[0] = tries; book[no] = rec;
    lines.push({ no: Number(no), pct, tries, p }); raw += p;
  }
  if (!Object.keys(book).length) delete st.ch[bookId];
  // 꾸준함: 그날 처음 푼 챕터에서 연속 일수를 센다
  let bonus = null;
  const d = dayKey(at);
  if (lines.length && st.streak.d !== d) {
    st.streak = { d, n: st.streak.d === prevDay(at) ? (st.streak.n || 0) + 1 : 1 };
    const b = streakBonus(st.streak.n);
    if (b) bonus = { days: st.streak.n, p: b };
  }
  const want = raw + (bonus ? bonus.p : 0);
  const today = st.day[d] || 0;
  const gained = POLICY.dailyMax > 0 ? Math.max(0, Math.min(want, POLICY.dailyMax - today)) : want;
  if (gained || st.day[d] != null) st.day[d] = today + gained;
  st.total += gained;
  // 하루 기록은 최근 14일만 남김
  const keys = Object.keys(st.day).sort();
  keys.slice(0, Math.max(0, keys.length - 14)).forEach((k) => delete st.day[k]);
  return { gained, raw, lines, bonus, capped: gained < want };
}

/* ---------- 읽은 책 · 방 크기 ---------- */
// 읽은 책 = 아래 둘 중 하나를 만족한 책 (틀린 문제 다시 풀기는 기록에 없어서 세지 않음)
//  1) 한 판에 minQ문제 이상 풀고 정답률 minPct% 이상
//  2) 여러 판을 합쳐 서로 다른 문제 minQ개 이상을 풀고, 각 문제를 처음 풀었을 때의 정답률이 minPct% 이상
//     (같은 문제를 다시 푼 것은 세지 않음. 챕터별로 나눠 푼 아이도 인정)
//  plays = 푼 기록 [{bookId, score, total, qids?, wrongIds?, at}] (오래된 것부터)
export function readBooks(plays, rule = POLICY.readRule) {
  const minQ = rule.minQ, minPct = rule.minPct, ok = new Set(), seen = {};
  for (const p of (plays || []).slice().sort((a, b) => (a.at || 0) - (b.at || 0))) {
    if (!p || !p.bookId) continue;
    const t = p.total || 0, sc = p.score || 0;
    if (t >= minQ && sc * 100 >= minPct * t) ok.add(p.bookId);
    if (Array.isArray(p.qids)) {
      const m = seen[p.bookId] || (seen[p.bookId] = new Map()), wrong = new Set(p.wrongIds || []);
      p.qids.forEach((q) => { if (!m.has(q)) m.set(q, !wrong.has(q)); });
    }
  }
  for (const [bid, m] of Object.entries(seen)) {
    const n = m.size, right = [...m.values()].filter(Boolean).length;
    if (n >= minQ && right * 100 >= minPct * n) ok.add(bid);
  }
  return ok;
}
export const readCount = (plays, rule) => readBooks(plays, rule).size;
//  sizes 를 주면 그걸 씀 (백오피스 '내 방' 탭에서 고친 site/room 의 sizes)
export function roomSize(nRead, sizes = POLICY.roomSizes) { let n = sizes[0][1]; for (const [need, size] of sizes) if (nRead >= need) n = Math.max(n, size); return n; }
export function nextRoom(nRead, sizes = POLICY.roomSizes) { const cur = roomSize(nRead, sizes); const x = sizes.find(([need, size]) => need > nRead && size > cur); return x ? { need: x[0], size: x[1], left: x[0] - nRead } : null; }

/* ---------- 문제 고르기 (사이트와 소급 계산이 같은 방식을 쓰도록 여기에 둠) ---------- */
// 큰 나머지 방식: 비율대로 나눈 몫을 먼저 주고, 남은 문제는 나머지가 큰 묶음부터. 문제가 모자란 묶음은 다른 묶음이 채운다
export function shareOut(n, groups) {
  const W = groups.reduce((s, g) => s + g.w, 0) || 1;
  const q = groups.map((g) => Math.min(g.list.length, Math.floor(n * g.w / W)));
  const rem = groups.map((g, i) => ({ i, r: n * g.w / W - Math.floor(n * g.w / W) })).sort((a, b) => b.r - a.r || b.i - a.i);
  let left = n - q.reduce((s, x) => s + x, 0);
  while (left > 0) {
    const open = rem.filter((x) => q[x.i] < groups[x.i].list.length); if (!open.length) break;
    for (const x of open) { if (!left) break; q[x.i]++; left--; }
  }
  return q;
}
// 고른 챕터마다 쪽수 비율로 묶음. 챕터가 하나면 앞·중간·뒤 셋으로
export function questionGroups(b, pool) {
  const chs = [...new Set(pool.map((q) => q.chapter))];
  if (chs.length > 1) return chs.map((no) => { const c = b.chapters.find((x) => x.no === no) || {}; const list = pool.filter((q) => q.chapter === no);
    return { w: c.pages || list.length, list, no }; });
  const c = b.chapters.find((x) => x.no === chs[0]) || {};
  const hasP = pool.every((q) => typeof q.p === "number") && c.pages;
  const pos = (q, i) => hasP ? (q.p - (c.start || 0)) / c.pages : i / pool.length;
  return [0, 1, 2].map((k) => ({ w: 1, list: pool.filter((q, i) => Math.min(2, Math.floor(pos(q, i) * 3)) === k), no: chs[0] })).filter((g) => g.list.length);
}
export function partChapters(b, part) {
  if (part === "all" || part == null) return b.chapters.map((c) => c.no);
  return String(part).split(",").map(Number).filter((n) => b.chapters.some((c) => c.no === n));
}

/* ---------- 예전 기록(장별 결과가 없는 판) 되살리기 ---------- */
// 예전 풀이 기록에는 맞힌 수·낸 수·틀린 문제 id만 있다. 장마다 몇 문제를 냈는지는 문제 고르는 방식(shareOut)이 정해져 있어서
// 지금 책 데이터로 다시 계산하고, 틀린 문제는 id로 장을 찾는다. 돌려주는 값: { chs, how }
//  how: "saved"(새 기록) | "exact"(모든 문제를 냈거나 한 장만 푼 판) | "split"(장별 문제 수를 다시 계산) | "guess"(틀린 문제 id가 없거나 책이 바뀌어 일부 짐작)
export function playChapters(b, play) {
  if (play.chs && typeof play.chs === "object") return { chs: play.chs, how: "saved" };
  const nos = partChapters(b, play.part);
  const pool = b.questions.filter((q) => nos.includes(q.chapter));
  const total = play.total || 0, wrongN = Math.max(0, total - (play.score || 0));
  const asked = {};
  let how = "split";
  const used = [...new Set(pool.map((q) => q.chapter))];
  if (total >= pool.length) { pool.forEach((q) => asked[q.chapter] = (asked[q.chapter] || 0) + 1); how = "exact"; }
  else if (used.length === 1) { asked[used[0]] = total; how = "exact"; }
  else { const g = questionGroups(b, pool); shareOut(total, g).forEach((n, i) => { if (n) asked[g[i].no] = (asked[g[i].no] || 0) + n; }); }
  const sum = Object.values(asked).reduce((s, x) => s + x, 0);
  if (sum !== total) how = "guess";
  const chOf = Object.fromEntries(pool.map((q) => [q.id, q.chapter]));
  const wrong = {}; let known = 0;
  for (const id of play.wrongIds || []) { const no = chOf[id]; if (no == null || !asked[no] || (wrong[no] || 0) >= asked[no]) continue; wrong[no] = (wrong[no] || 0) + 1; known++; }
  // 장을 모르는 틀린 문제(아주 예전 기록·바뀐 문제)는 장마다 낸 문제 수 비율로 나눈다
  let left = wrongN - known;
  if (left > 0) {
    how = "guess";
    const room = Object.keys(asked).map((no) => ({ no, cap: asked[no] - (wrong[no] || 0) })).filter((x) => x.cap > 0);
    const capSum = room.reduce((s, x) => s + x.cap, 0) || 1, n = Math.min(left, capSum);
    const share = room.map((x) => ({ ...x, q: Math.floor(n * x.cap / capSum), r: n * x.cap / capSum % 1 }));
    let rest = n - share.reduce((s, x) => s + x.q, 0);
    share.slice().sort((a, b) => b.r - a.r).forEach((x) => { if (rest > 0 && x.q < x.cap) { x.q++; rest--; } });
    share.forEach((x) => { wrong[x.no] = (wrong[x.no] || 0) + x.q; });
  }
  const chs = {};
  for (const no of Object.keys(asked)) chs[no] = [asked[no] - (wrong[no] || 0), asked[no]];
  return { chs, how };
}
// 사용자 한 명의 모든 판(오래된 것부터)을 처음부터 다시 계산한다. books = {id: 책 데이터(questions 포함)}
//  돌려주는 값: { st, plays: 계산한 판 수, how: {saved, exact, split, guess, nobook} }
export function replayAll(plays, books) {
  const st = emptyPts(), how = { saved: 0, exact: 0, split: 0, guess: 0, nobook: 0 };
  for (const p of plays.slice().sort((a, b) => (a.at || 0) - (b.at || 0))) {
    const b = books[p.bookId];
    if (!b) { how.nobook++; continue; }
    const r = playChapters(b, p); how[r.how]++;
    applyPlay(st, p.bookId, r.chs, p.at || 0);
  }
  return { st, how };
}
