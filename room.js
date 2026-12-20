// 책자람 '내 방' (#room): 2.5D 아이소메트릭 방 꾸미기 + 가게 (room-prototype/index.html 을 사이트로 옮긴 것)
//  바닥 1칸 = 1m = 2×2 셀(0.5m), 세로 1m = 78.5px, 벽 2.3m. 가구 크기는 실제 치수로 발자국(셀)을 정한다.
//  아이템 목록·분류·가격·살 수 있는 단계는 room-catalog.js (백오피스 '내 방' 탭에서 고치면 Firestore site/room).
//  그림 비율은 그림 파일에서 바로 읽는다 → 새 그림으로 바꿔도 코드를 고칠 필요 없음.
//  방 크기(한 변 칸 수)는 app.js 가 읽은 책 수로 정해서 넘긴다. 아이가 직접 바꾸지 않는다.
//  저장: opts.save({v:2, items:[{k,i,j,f,b,wall,s}], chars:[{av,face,look}], av, face, outfit(첫 캐릭터), floor, wallp}) → 사용자 문서 room 필드
//  캐릭터: 처음 6×6 방은 1명, 방이 한 칸 넓어질 때마다 2명씩 더 데려올 수 있다(charLimit). 데려온 수 = 1 + inv.char_slot
//  사기: opts.buy(item) → app.js 가 포인트(pts.spent)·가진 물건(inv)을 고쳐 저장. 팔기는 없다.
//  평소에는 방을 구경만 하고(빈 바닥을 누르면 아이가 걸어감), '꾸미기'를 눌러야 물건을 옮긴다.
import { CATS, SUBS, placeOf, isPlaced, stageText, defaultOf, charLimit } from "./room-catalog.js?v=20261220k";

const TW = 128, TH = 64, A = "img/room/", U = (f) => A + f + "?v=3";
const VM = 78.5, WALLH = 2.3 * VM, WT = 0.12, SLAB = 12;
const FIELDS = ["k", "i", "j", "f", "b", "wall", "s"];
const AR = {};   // 그림 파일 → 세로/가로
function loadAR(files) {
  return Promise.all([...new Set(files)].filter((f) => f && !AR[f]).map((f) => new Promise((res) => {
    const im = new Image(); im.onload = () => { AR[f] = im.naturalHeight / im.naturalWidth || 1; res(); }; im.onerror = () => { AR[f] = 1; res(); }; im.src = U(f);
  })));
}

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
const fmtP = (n) => (n || 0).toLocaleString("ko-KR");

export async function roomView(app, opts) {
  const cfg = opts.config;
  const ITEMS = cfg.items.filter((x) => x && x.id);
  const byId = Object.fromEntries(ITEMS.map((x) => [x.id, x]));
  app.replaceChildren(el("p", { class: "loading" }, "방을 준비하는 중…"));
  await loadAR(ITEMS.flatMap((x) => [x.img, x.back]));
  const n = opts.size, next = opts.next;
  const K = (id) => byId[id];
  const itemImg = (o) => { const it = K(o.k); return o.b && it.back ? it.back : it.img; };

  /* ---------- 시험 모드: 방 크기 칩을 누르면 다른 크기들이 나온다 ---------- */
  function sizePick() {
    const menu = el("div", { class: "rm-sizes", hidden: true, role: "menu" }, opts.test.sizes.map((m) =>
      el("button", { type: "button", role: "menuitem", class: m === n ? "on" : null, onclick: () => { menu.hidden = true; if (m !== n) opts.test.setSize(m); } }, `${m}×${m}`)));
    const btn = el("button", { type: "button", class: "rm-size rm-size-b", "aria-haspopup": "menu", onclick: (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; } }, `${n}×${n} ▾`);
    document.addEventListener("click", function off(e) { if (!btn.isConnected) return document.removeEventListener("click", off); if (!menu.contains(e.target)) menu.hidden = true; });
    return el("span", { class: "rm-size-w" }, btn, menu);
  }
  /* ---------- 화면 ---------- */
  // PC·패드: 왼쪽에 방(미니룸), 오른쪽에 물건 목록. 방 틀은 방 비율에 맞춰 양옆이 뜨지 않게 한다.
  const stage = el("div", { class: "rm-stage" }), world = el("div", { class: "rm-world" });
  const decoBtn = el("button", { type: "button", class: "rm-deco", "aria-pressed": "false", onclick: () => setDeco(!deco) }, "꾸미기");
  const floatBar = el("div", { class: "rm-float", hidden: true },
    el("button", { type: "button", onclick: () => rotate(), "aria-label": "돌리기", title: "돌리기" }, el("span", { "aria-hidden": "true" }, "↻"), "돌리기"),
    el("button", { type: "button", onclick: () => putBack(), "aria-label": "넣기", title: "넣기" }, el("span", { "aria-hidden": "true" }, "↓"), "넣기"));
  const zoomIn = el("button", { type: "button", "aria-label": "크게 보기", onclick: () => zoomBy(1.25) }, "+");
  const zoomOut = el("button", { type: "button", "aria-label": "작게 보기", onclick: () => zoomBy(1 / 1.25) }, "−");
  const zoomBar = el("div", { class: "rm-zoom" }, zoomIn, zoomOut);
  stage.append(world, decoBtn, floatBar, zoomBar);
  const ptsEl = el("b", null, fmtP(opts.balance())), ptsEl2 = el("b", null, fmtP(opts.balance()));
  const panel = el("div", { class: "rm-panel" });
  const toastEl = el("div", { class: "rm-toast", role: "status" });
  const grow = opts.test ? el("div", { class: "rm-grow" }, el("span", null, "시험 모드: 방 크기를 직접 고르고, 포인트·단계와 상관없이 살 수 있어요. 포인트는 줄지 않아요."))
    : next
    ? el("div", { class: "rm-grow" }, el("span", null, `[10문제/정답률 60% 이상] 읽은 책 ${opts.nRead}권 · `, el("b", null, `${next.left}권`), ` 더 읽으면 ${next.size}×${next.size} 방으로 넓어져요`))
    : el("div", { class: "rm-grow" }, el("span", null, `[10문제/정답률 60% 이상] 읽은 책 ${opts.nRead}권 · 가장 큰 방이에요!`));
  // 왼쪽은 방만(화면에 붙어 있음), 오른쪽에 이름·단계·포인트 → 물건 목록 → 읽은 책 문구. 내려도 오른쪽만 움직인다.
  const head = el("div", { class: "rm-head" },
      el("h1", null, `${opts.name}의 방`),
      opts.test ? sizePick() : el("span", { class: "rm-size", title: "읽은 책이 늘면 넓어져요" }, `${n}×${n}`),
      opts.test ? el("span", { class: "rm-test" }, "시험 모드") : null,
      el("span", { class: "rm-lv" }, stageText(opts.stage)),
      el("span", { class: "rm-pts" }, "포인트 ", ptsEl, "P"));
  // 방 틀은 원래 자리 그대로 붙어 있게: 위 메뉴 높이 + 본문 위 여백
  const topH = () => { const t = document.querySelector("header.top"); const pt = parseFloat(getComputedStyle(app).paddingTop) || 0;
    document.documentElement.style.setProperty("--rmTop", (t ? t.offsetHeight : 0) + pt + "px"); };
  topH();
  // 스마트폰: 게임처럼 한 화면에 고정 — 위에 이름·단계·포인트, 가운데 방(화면 좌우 꽉), 아래 '물건 고르기' 버튼 하나.
  //  물건 목록은 버튼을 누르면 아래에서 올라오는 팝업에 뜨고, '배치'처럼 방에 바로 적용되는 버튼을 누르면 닫힌다.
  const sheetBody = el("div", { class: "rm-sheet-b" });
  const sheet = el("div", { class: "rm-sheet", hidden: true, role: "dialog", "aria-modal": "true", "aria-label": "물건 고르기" },
    el("div", { class: "rm-sheet-bg", onclick: () => openSheet(false) }),
    el("div", { class: "rm-sheet-in" },
      el("div", { class: "rm-sheet-h" }, el("b", null, "물건 고르기"), el("span", { class: "rm-pts" }, "포인트 ", ptsEl2, "P"),
        el("button", { type: "button", class: "rm-sheet-x", "aria-label": "닫기", onclick: () => openSheet(false) }, "✕")),
      sheetBody));
  const pickBtn = el("button", { type: "button", class: "rm-pick", onclick: () => openSheet(true) }, "🛋️ 물건 고르기");
  const frame = el("div", { class: "rm-frame" }, stage);
  const leftCol = el("div", { class: "rm-left" }, frame, el("div", { class: "rm-bar" }, pickBtn));
  const rightCol = el("div", { class: "rm-right" });
  function openSheet(on) { sheet.hidden = !on; if (on) sheetBody.scrollTop = 0; }
  const phone = matchMedia("(max-width: 720px)");
  function arrange() {
    if (phone.matches) { leftCol.prepend(head); sheetBody.append(panel, grow); }
    else { openSheet(false); rightCol.append(head, panel, grow); }
    topH();
  }
  phone.addEventListener("change", function onPhone() { if (!stage.isConnected) return phone.removeEventListener("change", onPhone); arrange(); });
  app.replaceChildren(el("section", { class: "room-page" },
    el("div", { class: "rm-body" }, leftCol, rightCol),
    sheet, toastEl));
  arrange();

  /* ---------- 상태 ---------- */
  let uid = 1, sel = null, deco = false, scale = 1, tx = 0, ty = 0, zoom = null, panX = 0, panY = 0, ox = 0, oy = 0, WW = 0, WH = 0;
  const S = { n, items: [], chars: [], floor: defaultOf(ITEMS, "flooring"), wallp: defaultOf(ITEMS, "wallpaper") };
  const LOOK0 = defaultOf(ITEMS, "outfit");
  const saved = opts.saved && Array.isArray(opts.saved.items) ? opts.saved : null;
  {
    const START = { av: [3.5, 4.5], items: [
      { k: "rug", i: 2, j: 2, f: 0 }, { k: "desk", i: 2, j: 0, f: 0 }, { k: "chair", i: 3, j: 1, f: 0, b: 1 }, { k: "shelf", i: 0, j: 2, f: 1 }, { k: "bed", i: 6, j: 0, f: 0 },
      { k: "sofa", i: 0, j: 4, f: 0 }, { k: "plant", i: 0, j: 6, f: 0 }, { k: "lamp", i: 0, j: 7, f: 0 }, { k: "plant", i: 7, j: 7, f: 0 },
      { k: "frame", wall: "R", s: 2 }, { k: "window", wall: "R", s: 1 }, { k: "curtain", wall: "R", s: 1 }] };
    const d = saved || START;
    S.items = d.items.filter((o) => o && K(o.k) && isPlaced(K(o.k))).map((o) => ({ ...o, id: uid++ }));
    const one = (c) => ({ av: Array.isArray(c.av) && c.av.length === 2 ? c.av.slice() : [3.5, 4.5], face: c.face ? 1 : 0, look: c.look && K(c.look) ? c.look : LOOK0 });
    S.chars = Array.isArray(d.chars) && d.chars.length ? d.chars.filter(Boolean).map(one) : [one({ av: d.av, face: d.face, look: d.outfit })];
    ["floor", "wallp"].forEach((k) => { if (d[k] && K(d[k])) S[k] = d[k]; });
  }
  const N = () => S.n * 2;
  // 아바타 발 위치(칸 단위)는 바닥 안쪽에만: 뒤쪽 벽에서 0.5칸, 앞쪽 바닥 끝에서 1.2칸(몸이 바닥 밖으로 삐져나오지 않게)
  const avClamp = (v) => Math.max(0.5, Math.min(N() - 1.2, +v || 0.5));
  const owned = (id) => { const it = K(id); return it ? (it.starter || 0) + ((opts.inv()[id]) || 0) : 0; };
  const usedN = (id) => S.items.filter((o) => o.k === id).length;
  const left = (id) => owned(id) - usedN(id);
  const LIMIT = charLimit(n);
  const slots = () => Math.min(LIMIT, 1 + ((opts.inv().char_slot) || 0));
  let cur = 0;   // 고른 캐릭터 (걷기·입히기는 이 캐릭터)
  const CH = () => S.chars[cur] || S.chars[0];
    let saveT = null;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const items = S.items.map((o) => { const x = {}; FIELDS.forEach((k) => { if (o[k] != null) x[k] = o[k]; }); return x; });
      const r2 = (v) => Math.round(v * 100) / 100;
      const chars = S.chars.map((c) => ({ av: [r2(c.av[0]), r2(c.av[1])], face: c.face ? 1 : 0, look: c.look }));
      opts.save({ v: 2, items, chars, av: chars[0].av, face: chars[0].face, outfit: chars[0].look, floor: S.floor, wallp: S.wallp });
    }, 700);
  }
  const tex = (k) => K(S[k]).img;

  /* ---------- 자리 계산 ---------- */
  const P = (i, j) => [(i - j) * TW / 4, (i + j) * TH / 4];
  const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
  const OL = [-TW / 2 * WT, -TH / 2 * WT], OR = [TW / 2 * WT, -TH / 2 * WT], UP = [0, -WALLH];
  const dims = (it) => [it.w || 1, it.h || 1];
  function fp(o) { const [w, h] = dims(K(o.k)); return o.f ? [h, w] : [w, h]; }
  const isFlat = (it) => placeOf(it) === "flat";
  const isWall = (it) => ["wall", "cover"].includes(placeOf(it));
  const isCover = (it) => placeOf(it) === "cover";
  const isWindow = (it) => it.cat === "window";
  function fits(o, i, j, f) {
    const it = K(o.k); const [w0, h0] = dims(it); const [w, h] = f ? [h0, w0] : [w0, h0];
    if (i < 0 || j < 0 || i + w > N() || j + h > N()) return false;
    for (const x of S.items) {
      if (x === o || x.wall || x.i == null) continue;
      if (isFlat(K(x.k)) !== isFlat(it)) continue;
      const [ow, oh] = fp(x);
      if (i < x.i + ow && x.i < i + w && j < x.j + oh && x.j < j + h) return false;
    }
    return true;
  }
  const blocked = (i, j) => S.items.some((o) => !o.wall && !isFlat(K(o.k)) && (() => { const [w, h] = fp(o); return i >= o.i && i < o.i + w && j >= o.j && j < o.j + h; })());
  function wallFree(o, side, s) {
    if (s < 0 || s >= S.n) return false;
    const here = S.items.filter((x) => x !== o && x.wall === side && x.s === s);
    if (isCover(K(o.k))) return here.some((x) => isWindow(K(x.k))) && !here.some((x) => isCover(K(x.k)));
    return !here.some((x) => !isCover(K(x.k)));
  }
  const curtainsOf = (w) => S.items.filter((o) => isCover(K(o.k)) && o.wall === w.wall && o.s === w.s);
  // 새 물건 자리 찾기 (아바타 자리는 피함)
  function findSpot(o) {
    const it = K(o.k);
    if (isWall(it)) { for (const side of ["R", "L"]) for (let s = 0; s < S.n; s++) if (wallFree(o, side, s)) { o.wall = side; o.s = s; return true; } return false; }
    for (let f = 0; f < 2; f++) for (let i = 0; i < N(); i++) for (let j = 0; j < N(); j++) {
      if (!fits(o, i, j, f)) continue;
      const [w0, h0] = dims(it); const [w, h] = f ? [h0, w0] : [w0, h0];
      if (!isFlat(it) && S.chars.some((c) => c.av[0] >= i && c.av[0] < i + w && c.av[1] >= j && c.av[1] < j + h)) continue;
      o.i = i; o.j = j; o.f = f; return true;
    }
    return false;
  }
  const noSpot = (it) => isCover(it) ? "커튼을 달 빈 창문이 없어요. 창문을 먼저 걸어 주세요" : isWall(it) ? "벽에 빈자리가 없어요" : "방에 빈자리가 없어요. 물건을 넣거나, 책을 더 읽어 방을 넓혀 보세요";

  // 가진 것보다 많이 놓였거나(되판 뒤 등) 방보다 큰 자리에 있으면 내 물건으로 돌려보냄
  {
    const before = S.items.length;
    S.items = S.items.filter((o) => o.wall ? o.s < n : (() => { const [w, h] = fp(o); return o.i >= 0 && o.j >= 0 && o.i + w <= 2 * n && o.j + h <= 2 * n; })());
    const cnt = {}; S.items = S.items.filter((o) => (cnt[o.k] = (cnt[o.k] || 0) + 1) <= owned(o.k));
    S.items = S.items.filter((o) => placeOf(K(o.k)) !== "cover" || S.items.some((w) => isWindow(K(w.k)) && w.wall === o.wall && w.s === o.s));
    ["floor", "wallp"].forEach((k) => { if (!owned(S[k])) S[k] = defaultOf(ITEMS, k === "floor" ? "flooring" : "wallpaper"); });
    S.chars = S.chars.slice(0, slots());
    S.chars.forEach((c) => { if (!owned(c.look)) c.look = LOOK0; c.av = c.av.map(avClamp); });
    if (saved && S.items.length < before) setTimeout(() => toast("방에 못 놓는 물건은 목록으로 돌아갔어요"), 300);
  }
  /* ---------- 그리기 ---------- */
  function layout() {
    ox = S.n * TW / 2 + 30; oy = WALLH + 24;
    WW = S.n * TW + 60; WH = oy + S.n * TH + SLAB + 24;
    world.style.width = WW + "px"; world.style.height = WH + "px";
    place();
  }
  // 방 틀(.rm-stage)은 방 크기와 상관없이 늘 같은 크기. 처음엔 방 전체가 보이고(가장 작게),
  // '+'로 4×4 방이 틀을 꽉 채우는 배율까지 크게 볼 수 있다. 크게 보면 끌어서 보는 곳을 옮긴다.
  const fitS = () => Math.min(stage.clientWidth / WW, stage.clientHeight / WH) || 1;
  const maxS = () => { const w4 = 4 * TW + 60, h4 = WALLH + 24 + 4 * TH + SLAB + 24; return Math.max(fitS(), Math.min(stage.clientWidth / w4, stage.clientHeight / h4)); };
  function place() {
    const sw = stage.clientWidth, sh = stage.clientHeight, lo = fitS(), hi = maxS();
    scale = Math.min(hi, Math.max(lo, zoom || lo));
    const mx = Math.max(0, (WW * scale - sw) / 2), my = Math.max(0, (WH * scale - sh) / 2);
    panX = Math.max(-mx, Math.min(mx, panX)); panY = Math.max(-my, Math.min(my, panY));
    tx = (sw - WW * scale) / 2 + panX; ty = (sh - WH * scale) / 2 + panY;
    world.style.transform = `translate(${tx}px,${ty}px) scale(${scale})`;
    stage.scrollLeft = 0; stage.scrollTop = 0;
    zoomIn.disabled = scale >= hi - 1e-6; zoomOut.disabled = scale <= lo + 1e-6;
    stage.classList.toggle("zoomed", scale > lo + 1e-6);
  }
  function zoomBy(f) {
    const old = scale; zoom = Math.min(maxS(), Math.max(fitS(), scale * f));
    if (zoom <= fitS() + 1e-6) zoom = null;
    const now = zoom || fitS(); panX *= now / old; panY *= now / old;
    place(); placeFloat();
  }
  function img(src, x, y, w, h, z, extra) {
    const e = document.createElement("img"); e.src = U(src); e.alt = ""; e.draggable = false;
    Object.assign(e.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px", zIndex: z });
    if (extra) extra(e); world.appendChild(e); return e;
  }
  function svgLayer(z, html) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("width", WW); s.setAttribute("height", WH); s.style.zIndex = z; s.innerHTML = html; world.appendChild(s); return s;
  }
  const pts = (a) => a.map(([x, y]) => `${(ox + x).toFixed(1)},${(oy + y).toFixed(1)}`).join(" ");
  function draw() {
    if (!stage.isConnected) return;
    layout(); world.textContent = "";
    const n = S.n, C = N(), fl = tex("floor"), wl = tex("wallp");
    for (let s = 0; s <= 2 * n - 2; s++) for (let a = 0; a < n; a++) { const b = s - a; if (b < 0 || b >= n) continue;
      const [x, y] = P(2 * a, 2 * b); img(fl, ox + x - TW / 2 - 1, oy + y - 0.5, TW + 2, TH + 1, 1); }
    const L0 = P(0, 0), L1 = P(0, C), R1 = P(C, 0), D = P(C, C);
    let g = "", q = "";
    for (let a = 0; a <= C; a += 2) g += `<polyline points="${pts([P(a, 0), P(a, C)])}"/><polyline points="${pts([P(0, a), P(C, a)])}"/>`;
    for (let a = 1; a < C; a += 2) q += `<polyline points="${pts([P(a, 0), P(a, C)])}"/><polyline points="${pts([P(0, a), P(C, a)])}"/>`;
    const gl = P(0, C / 2), gl2 = P(0.9, C / 2), gr = P(C / 2, 0), gr2 = P(C / 2, 0.9);
    svgLayer(2, `<defs>
      <linearGradient id="rmAoL" gradientUnits="userSpaceOnUse" x1="${ox + gl[0]}" y1="${oy + gl[1]}" x2="${ox + gl2[0]}" y2="${oy + gl2[1]}"><stop offset="0" stop-color="#5a3517" stop-opacity=".32"/><stop offset="1" stop-color="#5a3517" stop-opacity="0"/></linearGradient>
      <linearGradient id="rmAoR" gradientUnits="userSpaceOnUse" x1="${ox + gr[0]}" y1="${oy + gr[1]}" x2="${ox + gr2[0]}" y2="${oy + gr2[1]}"><stop offset="0" stop-color="#5a3517" stop-opacity=".24"/><stop offset="1" stop-color="#5a3517" stop-opacity="0"/></linearGradient></defs>
      <polygon points="${pts([L0, L1, P(0.9, C), P(0.9, 0)])}" fill="url(#rmAoL)"/>
      <polygon points="${pts([L0, R1, P(C, 0.9), P(0, 0.9)])}" fill="url(#rmAoR)"/>
      <g stroke="#6b4222" stroke-opacity=".13" fill="none">${g}</g>
      <g class="rm-sub" stroke="#6b4222" stroke-opacity="0" stroke-dasharray="3 4" fill="none">${q}</g>
      <polygon class="rm-hl" points="" fill-opacity=".35" stroke-width="2"/>`);
    const wh = TW / 2 * (AR[wl] || 423 / 128);
    for (let s = 0; s < n; s++) {
      const [lx, ly] = P(0, 2 * s + 2); img(wl, ox + lx - 0.5, oy + ly - wh + 1, TW / 2 + 1, wh, 3, (e) => e.style.filter = "brightness(.9)");
      const [rx] = P(2 * s, 0), [, ry] = P(2 * s + 2, 0); img(wl, ox + rx - 0.5, oy + ry - wh + 1, TW / 2 + 1, wh, 3, (e) => e.style.transform = "scaleX(-1)");
    }
    const A2 = add(L1, UP), B = add(L0, UP), Cc = add(R1, UP);
    svgLayer(4, `
      <polygon points="${pts([L1, add(L1, OL), add(A2, OL), A2])}" fill="#ead6b8" stroke="#b98a5c" stroke-width="1"/>
      <polygon points="${pts([R1, add(R1, OR), add(Cc, OR), Cc])}" fill="#dcc3a0" stroke="#b98a5c" stroke-width="1"/>
      <polygon points="${pts([A2, B, Cc, add(Cc, OR), add(add(B, OR), OL), add(A2, OL)])}" fill="#fbf1e2" stroke="#b98a5c" stroke-width="1.2" stroke-linejoin="round"/>
      <polygon points="${pts([add(L1, OL), D, add(D, [0, SLAB]), add(add(L1, OL), [0, SLAB])])}" fill="#c68a55" stroke="#8f5a2e" stroke-width="1"/>
      <polygon points="${pts([D, add(R1, OR), add(add(R1, OR), [0, SLAB]), add(D, [0, SLAB])])}" fill="#a96f3f" stroke="#8f5a2e" stroke-width="1"/>
      <polyline points="${pts([add(L1, OL), D, add(R1, OR)])}" fill="none" stroke="#f3c58f" stroke-width="1.5"/>`);
    for (const o of S.items) drawItem(o);
    drawAvatar(); drawBars();
  }
  function wallSpot(side, s, hm = 1.5) { const [x, y] = side === "L" ? P(0, 2 * s + 1) : P(2 * s + 1, 0); return [x, y - hm * VM]; }
  function itemBox(o) {
    const it = K(o.k), f = itemImg(o), ar = AR[f] || 1;
    if (o.wall) {
      const w = (it.dw || 0.4) * TW, h = w * ar, [cx, cy] = wallSpot(o.wall, o.s, it.hm || 1.5);
      return { x: ox + cx - w / 2, y: oy + cy - h / 2, w, h, z: isCover(it) ? 6 : 5, t: o.wall === "L" ? "scaleX(-1)" : "" };
    }
    const [w, h] = fp(o);
    const cx = ((o.i + w / 2) - (o.j + h / 2)) * TW / 4, by = (o.i + o.j + w + h) * TH / 4;
    const dw = (it.dw || 0.5) * TW, dh = dw * ar;
    return { x: ox + cx - dw / 2, y: oy + by - dh + (it.lift || 3), w: dw, h: dh, z: isFlat(it) ? 6 : 100 + Math.round((o.i + o.j + w + h - 1) * 10), t: o.f ? "scaleX(-1)" : "" };
  }
  function drawItem(o) {
    const b = itemBox(o), it = K(o.k);
    o.el = img(itemImg(o), b.x, b.y, b.w, b.h, b.z, (e) => { e.className = "it" + (sel === o ? " sel" : "") + (placeOf(it) === "pet" ? " pet" : ""); e.style.transform = b.t; e.dataset.id = o.id; e.alt = it.name; });
  }
  // 캐릭터 그림은 모두 높이 680px 틀(발이 아래 끝). 예전 602px 키가 1.25m 로 보이게 틀 전체를 1.25m × 680/602 로 그린다.
  function avBox(c) { const f = K(c.look).img; const [x, y] = P(c.av[0], c.av[1]); const h = 1.25 * VM * 680 / 602, w = h / (AR[f] || 680 / 300);
    return { left: ox + x - w / 2 + "px", top: oy + y - h + 4 + "px", width: w + "px", height: h + "px",
      zIndex: 5000 + Math.round((c.av[0] + c.av[1]) * 10),  /* 가구 뒤에 숨지 않게 늘 맨 앞, 캐릭터끼리는 앞뒤 순서대로 */ transform: c.face ? "scaleX(-1)" : "" }; }
  function drawAvatar() {
    S.chars.forEach((c, k) => { c.el = img(K(c.look).img, 0, 0, 0, 0, 0, (e) => { e.className = "rm-av" + (k === cur && S.chars.length > 1 ? " on" : ""); e.dataset.ch = k; e.alt = `캐릭터 ${k + 1}`; }); Object.assign(c.el.style, avBox(c)); });
  }
  const placeAvatar = (c) => { c.av = c.av.map(avClamp); if (c.el) Object.assign(c.el.style, avBox(c)); };
  function pickChar(k) { if (k === cur || !S.chars[k]) return; cur = k; S.chars.forEach((c, i) => c.el && c.el.classList.toggle("on", i === cur && S.chars.length > 1)); drawPanel(); }
  // 새 캐릭터 자리: 가구가 없고 다른 캐릭터와 겹치지 않는 칸, 방 가운데에 가까운 곳부터
  function charSpot() {
    const mid = N() / 2, cells = [];
    for (let i = 0; i < N(); i++) for (let j = 0; j < N(); j++) cells.push([i, j]);
    cells.sort((a, b) => Math.hypot(a[0] - mid, a[1] - mid) - Math.hypot(b[0] - mid, b[1] - mid));
    const free = ([i, j], d) => !blocked(i, j) && i < N() - 1 && j < N() - 1 && !S.chars.some((x) => Math.hypot(x.av[0] - (i + 0.5), x.av[1] - (j + 0.5)) < d);
    const c = cells.find((x) => free(x, 2)) || cells.find((x) => free(x, 1));
    return c ? [avClamp(c[0] + 0.5), avClamp(c[1] + 0.5)] : [avClamp(mid), avClamp(mid)];
  }
  async function addChar() {
    if (S.chars.length >= LIMIT) { toast(`지금 방에는 ${LIMIT}명까지 살 수 있어요. 방이 넓어지면 2명씩 더 데려올 수 있어요`); return; }
    if (S.chars.length >= slots()) {
      const price = cfg.charPrice || 0;
      if (!opts.test && !confirm(`캐릭터를 한 명 더 데려올까요? ${fmtP(price)}P를 써요`)) return;
      const r = await opts.buy({ id: "char_slot", name: "캐릭터", price, level: 0, slot: true });
      if (!r.ok) { toast(r.msg); return; }
      toast(r.free ? "캐릭터가 한 명 더 왔어요 (시험 모드, 포인트 그대로)" : price ? `캐릭터가 한 명 더 왔어요! -${fmtP(price)}P` : "캐릭터가 한 명 더 왔어요!");
    }
    const used = new Set(S.chars.map((c) => c.look));
    const look = (ITEMS.find((it) => placeOf(it) === "avatar" && owned(it.id) && !used.has(it.id)) || K(LOOK0)).id;
    S.chars.push({ av: charSpot(), face: 0, look }); cur = S.chars.length - 1;
    save(); draw(); drawPanel();
  }
  let tt; function toast(m) { toastEl.textContent = m; toastEl.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove("on"), 2000); }

  /* ---------- 꾸미기 · 고른 가구 옆 버튼 2개 ---------- */
  function setDeco(on) {
    deco = on; if (!on) sel = null;
    stage.classList.toggle("deco", on);
    decoBtn.setAttribute("aria-pressed", String(on)); decoBtn.textContent = on ? "완료" : "꾸미기";
    draw();
  }
  // 고른 가구 바로 위(자리가 없으면 아래)에 돌리기·넣기. 방 틀 밖으로 나가지 않게 맞춘다.
  function placeFloat() {
    const b = sel && sel.el && itemBox(sel);
    floatBar.hidden = !b;
    if (!b) return;
    const L = tx + b.x * scale, T = ty + b.y * scale, R = L + b.w * scale, B = T + b.h * scale;
    const fw = floatBar.offsetWidth, fh = floatBar.offsetHeight, sw = stage.clientWidth, sh = stage.clientHeight;
    let x = (L + R) / 2 - fw / 2, y = T - fh - 6;
    if (y < 6) y = B + 6;
    if (y + fh > sh - 6) y = Math.max(6, (T + B) / 2 - fh / 2);
    x = Math.max(6, Math.min(sw - fw - 6, x));
    floatBar.style.left = x + "px"; floatBar.style.top = y + "px";
  }
  function drawBars() {
    ptsEl.textContent = ptsEl2.textContent = fmtP(opts.balance());
    placeFloat();
  }
  function rotate() {
    if (!sel) return; const it = K(sel.k);
    if (sel.wall) { const side = sel.wall === "L" ? "R" : "L"; const cs = isWindow(it) ? curtainsOf(sel) : []; if (wallFree(sel, side, sel.s)) { sel.wall = side; cs.forEach((c) => c.wall = side); } else { toast("반대쪽 벽에 자리가 없어요"); return; } }
    else if (it.back) { const m = ((sel.f ? 1 : 0) + (sel.b ? 2 : 0) + 1) % 4; sel.f = m & 1; sel.b = m >> 1; }
    else { if (fits(sel, sel.i, sel.j, !sel.f)) sel.f = sel.f ? 0 : 1; else { toast("돌리기엔 자리가 좁아요"); return; } }
    save(); draw();
  }
  function putBack() { if (!sel) return; const cs = isWindow(K(sel.k)) ? curtainsOf(sel) : []; S.items = S.items.filter((o) => o !== sel && !cs.includes(o)); sel = null; save(); draw(); drawPanel(); }

  /* ---------- 사기 · 배치 ---------- */
  async function buyItem(it) {
    if (!opts.test && !confirm(`${it.name}을(를) ${fmtP(it.price)}P에 살까요?`)) return;
    const r = await opts.buy(it);
    if (!r.ok) { toast(r.msg); return; }
    toast(r.free ? `${it.name}을(를) 받았어요 (시험 모드, 포인트 그대로)` : `${it.name}을(를) 샀어요! -${fmtP(it.price)}P`);
    draw(); drawPanel();
  }
  function useItem(it) {
    const place = placeOf(it);
    if (place === "floortex") S.floor = it.id; else if (place === "walltex") S.wallp = it.id; else if (place === "avatar") CH().look = it.id;
    else {
      if (left(it.id) <= 0) { toast("남은 것이 없어요. 방에 있는 것을 '넣기' 하거나 더 사요"); return; }
      const o = { k: it.id, id: uid++ };
      if (!findSpot(o)) { toast(noSpot(it)); return; }
      S.items.push(o); sel = o;
      if (!deco) { deco = true; stage.classList.add("deco"); decoBtn.setAttribute("aria-pressed", "true"); decoBtn.textContent = "완료"; }
      if (!phone.matches) stage.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    openSheet(false);   // 방에 바로 적용됐으니 팝업은 닫는다
    save(); draw(); drawPanel();
  }

  /* ---------- 오른쪽 목록: 분류 줄 + 전체/보유중, 칸마다 '배치'·'구매' ---------- */
  const UI = { mine: false, top: "furniture", sub: "all" };
  const inUse = (it) => S.floor === it.id || S.wallp === it.id || CH().look === it.id;
  function drawPanel() {
    const mine = UI.mine;
    const visible = ITEMS.filter((it) => mine ? owned(it.id) > 0 : !it.hidden);
    const topsWith = new Set(visible.map((it) => SUBS[it.cat] && SUBS[it.cat].top));
    if (!CATS.some((c) => c.id === UI.top)) UI.top = CATS[0].id;
    const cat = CATS.find((c) => c.id === UI.top);
    const list = visible.filter((it) => SUBS[it.cat] && SUBS[it.cat].top === UI.top && (UI.sub === "all" || it.cat === UI.sub))
      .sort((a, b) => (a.level || 0) - (b.level || 0) || (a.price || 0) - (b.price || 0));
    const card = (it) => {
      const lock = !opts.test && (it.level || 0) > opts.stage, have = owned(it.id), placed = isPlaced(it);
      const price = lock ? `🔒 ${it.level}단계` : it.price ? `${fmtP(it.price)}P` : "기본";
      const put = have ? el("button", { type: "button", class: "rm-b put", disabled: placed ? left(it.id) <= 0 : inUse(it), onclick: () => useItem(it),
        title: placed && left(it.id) <= 0 ? "가진 것을 모두 놓았어요" : null }, placeOf(it) === "avatar" ? "입히기" : "배치") : null;
      const buy = it.price ? el("button", { type: "button", class: "rm-b buy", disabled: lock || (!opts.test && opts.balance() < it.price), onclick: () => buyItem(it),
        title: lock ? `${stageText(it.level)}부터 살 수 있어요` : !opts.test && opts.balance() < it.price ? `포인트가 ${fmtP(it.price - opts.balance())}P 모자라요` : null }, "구매하기") : null;
      return el("div", { class: "rm-card" + (lock && !have ? " lock" : "") + (have ? " have" : "") },
        el("span", { class: "rm-ci" }, el("img", { src: U(it.img), alt: "", loading: "lazy" })),
        el("span", { class: "rm-cn" }, it.name),
        el("span", { class: "rm-cp" }, price),
        have ? el("span", { class: "rm-own", title: placed ? `방에 ${usedN(it.id)}개 놓음` : inUse(it) ? "쓰는 중" : null }, `${have}개`) : null,
        el("div", { class: "rm-cb" }, put, buy));
    };
    panel.replaceChildren(...[
      el("div", { class: "rm-topsrow" },
        el("div", { class: "rm-tops", role: "tablist" }, CATS.map((c) => el("button", { type: "button", role: "tab", "aria-selected": String(c.id === UI.top), class: topsWith.has(c.id) ? null : "dim",
          onclick: () => { UI.top = c.id; UI.sub = "all"; drawPanel(); } }, c.name.replace(/\s+/g, "")))),
        el("div", { class: "rm-side" },
          el("button", { type: "button", class: "rm-own-tg", "aria-pressed": String(mine), onclick: () => { UI.mine = !UI.mine; drawPanel(); },
            title: "누를 때마다 전체 ↔ 보유중" }, el("span", { class: mine ? null : "on" }, "전체"), el("span", { class: mine ? "on" : null }, "보유중")),
          el("div", { class: "rm-chars", role: "group", "aria-label": "내 캐릭터" }, S.chars.map((c, k) =>
            el("button", { type: "button", class: "rm-ch", "aria-pressed": String(k === cur), title: `캐릭터 ${k + 1} · ${K(c.look).name}`, "aria-label": `캐릭터 ${k + 1} 고르기`,
              onclick: () => { pickChar(k); } }, el("img", { src: U(K(c.look).img), alt: "" })))),
          el("button", { type: "button", class: "rm-ch-add", onclick: () => addChar(), disabled: S.chars.length >= LIMIT,
            title: S.chars.length >= LIMIT ? `지금 방에는 ${LIMIT}명까지 · 방이 넓어지면 2명씩 더` : S.chars.length < slots() ? "캐릭터 데려오기" : `캐릭터 한 명 더 · ${fmtP(cfg.charPrice || 0)}P` },
            "+ 캐릭터", el("small", null, S.chars.length >= LIMIT ? `${S.chars.length}/${LIMIT}명` : S.chars.length < slots() ? "무료" : `${fmtP(cfg.charPrice || 0)}P`)))),
      cat.subs.length > 1 ? el("div", { class: "rm-subs" }, [{ id: "all", name: "전체" }, ...cat.subs].map((s) => el("button", { type: "button", class: "pill", "aria-pressed": String(UI.sub === s.id),
        onclick: () => { UI.sub = s.id; drawPanel(); } }, s.name))) : null,
      list.length ? el("div", { class: "rm-grid" }, list.map(card))
        : el("p", { class: "rm-empty small muted" }, mine ? "이 분류에는 가진 물건이 없어요. '전체'를 눌러 골라 보세요." : UI.top === "pet" ? "펫은 곧 들어와요. 높은 단계가 되면 살 수 있어요!" : "곧 새 물건이 들어와요.")].filter(Boolean));
  }

  /* ---------- 끌기 · 걷기 ---------- */
  function toWorld(e) { const r = world.getBoundingClientRect(); return [(e.clientX - r.left) / scale - ox, (e.clientY - r.top) / scale - oy]; }
  function toGrid(x, y) { const a = x / (TW / 4), b = y / (TH / 4); return [(a + b) / 2, (b - a) / 2]; }
  function showHL(o, i, j, f, ok) {
    const hl = world.querySelector(".rm-hl"), sub = world.querySelector(".rm-sub");
    if (!o) { hl.setAttribute("points", ""); sub.setAttribute("stroke-opacity", "0"); return; }
    sub.setAttribute("stroke-opacity", ".3");
    const [w0, h0] = dims(K(o.k)); const [w, h] = f ? [h0, w0] : [w0, h0];
    hl.setAttribute("points", pts([P(i, j), P(i + w, j), P(i + w, j + h), P(i, j + h)]));
    hl.setAttribute("fill", ok ? "#4cb782" : "#e5484d"); hl.setAttribute("stroke", ok ? "#2f8f5f" : "#b3261e");
  }
  function nearestWall(x, y) {
    let best = null, bd = 1e9;
    for (const side of ["L", "R"]) for (let s = 0; s < S.n; s++) { const [cx, cy] = wallSpot(side, s); const d = (cx - x) ** 2 + (cy - y) ** 2; if (d < bd) { bd = d; best = [side, s]; } }
    return best;
  }
  function walkTarget(x, y) {
    const [gi, gj] = toGrid(x, y); const i = Math.floor(gi), j = Math.floor(gj);
    if (i < 0 || j < 0 || i >= N() || j >= N()) return;
    walkTo(CH(), avClamp(i + 0.5), avClamp(j + 0.5));
  }
  function walkTo(c, ti, tj) {
    cancelAnimationFrame(c.walk);
    const [sx] = P(c.av[0], c.av[1]), [tx] = P(ti, tj); c.face = tx > sx ? 1 : 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { c.av = [ti, tj]; placeAvatar(c); save(); return; }
    let last = performance.now();
    const step = (now) => {
      if (!stage.isConnected) return;
      const dt = Math.max(0, (now - last) / 1000); last = now;
      const di = ti - c.av[0], dj = tj - c.av[1], dist = Math.hypot(di, dj), v = 6 * dt;
      if (!Number.isFinite(dist) || !(dist > Math.max(v, 1e-3))) { c.av = [ti, tj]; placeAvatar(c); save(); return; }
      c.av = [c.av[0] + di / dist * v, c.av[1] + dj / dist * v]; placeAvatar(c); c.walk = requestAnimationFrame(step);
    };
    c.walk = requestAnimationFrame(step);
  }
  let drag = null;
  stage.addEventListener("pointerdown", (e) => {
    const t = e.target.closest(".it"); const [x, y] = toWorld(e);
    if (e.target.closest(".rm-float,.rm-deco,.rm-zoom")) return;
    const avT = e.target.closest(".rm-av");
    if (avT && !deco) { pickChar(+avT.dataset.ch); drag = null; return; }   // 캐릭터를 누르면 그 캐릭터를 고름
    const floor = () => { stage.setPointerCapture(e.pointerId); return { floor: true, sx: e.clientX, sy: e.clientY, x, y, px: panX, py: panY }; };
    if (t && !deco) {
      const orig = S.items.find((o) => o.id == t.dataset.id);
      drag = floor(); if (orig && !isFlat(K(orig.k))) drag.look = orig; return;
    }
    if (t) {
      const orig = S.items.find((o) => o.id == t.dataset.id); if (!orig) return;
      const o = isCover(K(orig.k)) && S.items.find((w) => isWindow(K(w.k)) && w.wall === orig.wall && w.s === orig.s) || orig;
      e.preventDefault(); stage.setPointerCapture(e.pointerId);
      const [gi, gj] = toGrid(x, y);
      drag = { o, orig, x, y, sx: e.clientX, sy: e.clientY, moved: false, oi: o.wall ? 0 : gi - o.i, oj: o.wall ? 0 : gj - o.j, ni: o.i, nj: o.j, nw: o.wall, ns: o.s, ok: true };
      return;
    }
    drag = floor();
  });
  stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (drag.floor) {  // 빈 곳을 누른 채 움직이면 보는 곳 옮기기
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.pan && Math.hypot(dx, dy) < 6) return;
      drag.pan = true; panX = drag.px + dx; panY = drag.py + dy; place(); placeFloat(); return;
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
    if (!drag.moved) floatBar.hidden = true;
    drag.moved = true; const o = drag.o; const [x, y] = toWorld(e);
    if (o.wall) {
      const [side, s] = nearestWall(x, y); drag.nw = side; drag.ns = s; drag.ok = wallFree(o, side, s);
      for (const w of [o, ...(isWindow(K(o.k)) ? curtainsOf(o) : [])]) { const b = itemBox({ ...w, wall: side, s }); Object.assign(w.el.style, { left: b.x + "px", top: b.y + "px", transform: b.t, opacity: drag.ok ? 1 : 0.5 }); }
      return;
    }
    const [gi, gj] = toGrid(x, y);
    const i = Math.round(gi - drag.oi), j = Math.round(gj - drag.oj);
    drag.ni = i; drag.nj = j; drag.ok = fits(o, i, j, o.f);
    const b = itemBox({ ...o, i, j }); Object.assign(o.el.style, { left: b.x + "px", top: b.y + "px", zIndex: 400 + b.z, opacity: drag.ok ? 1 : 0.6 });
    showHL(o, i, j, o.f, drag.ok);
  });
  function end(e) {
    if (!drag) return; const d = drag; drag = null;
    if (d.floor && d.pan) return;
    if (d.look) {
      if (K(d.look.k).cat === "frame") toast("책을 다 읽고 받은 스티커가 여기에 걸려요");
      return;
    }
    if (d.floor) {
      if (sel) { sel = null; draw(); }
      walkTarget(d.x, d.y); return;
    }
    const o = d.o, it = K(o.k);
    if (!d.moved) { sel = sel === d.orig ? null : d.orig; draw(); return; }
    if (d.ok) { if (o.wall) { const cs = isWindow(it) ? curtainsOf(o) : []; o.wall = d.nw; o.s = d.ns; cs.forEach((c) => { c.wall = d.nw; c.s = d.ns; }); } else { o.i = d.ni; o.j = d.nj; } save(); }
    else toast("여기에는 놓을 수 없어요");
    sel = o; draw();
  }
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", () => { drag = null; draw(); });
  const onKey = (e) => { if (!stage.isConnected) return document.removeEventListener("keydown", onKey); if (e.key === "Escape") { if (!sheet.hidden) openSheet(false); else if (sel) { sel = null; draw(); } else if (deco) setDeco(false); } };
  document.addEventListener("keydown", onKey);
  const ro = new ResizeObserver(() => { if (!stage.isConnected) return ro.disconnect(); draw(); });
  ro.observe(stage);
  draw(); drawPanel();
}
