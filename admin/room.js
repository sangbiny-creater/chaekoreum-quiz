// 백오피스 '내 방' 탭: 방 꾸미기 아이템(분류·가격·살 수 있는 단계·크기·그림) · 방 크기 기준 · 되팔기 비율 · 포인트 소급 지급
//  저장: Firestore site/room { items, sizes:[{need,size}], sellRate, charPrice, updatedAt } — 누구나 읽기, 관리자만 쓰기 (firestore.rules site/{key})
//  분류는 room-catalog.js 의 CATS 를 사이트와 똑같이 쓴다. 그림 파일은 img/room/ 에 Claude가 올린다(여기서는 파일 이름만 고름).
import * as F from "../fb.js?v=20261204c";
import * as RC from "../room-catalog.js?v=20261220k";
import * as PT from "../points.js?v=20261220b";
const { fs } = F;
let H, toast, app;
const R = { view: "set", cfg: null, top: "all", pick: null, dirty: false, retro: null, files: [] };
export function initRoom(ctx) { H = ctx.h; toast = ctx.toast; app = ctx.app; }
const fmtP = (n) => (n || 0).toLocaleString("ko-KR");
const IMG = (f) => `../img/room/${f}?v=3`;

async function loadCfg() {
  const s = await fs.getDoc(fs.doc(F.db, "site", "room"));
  R.cfg = RC.normConfig(s.exists() ? s.data() : null);
  R.saved = s.exists();
  try { R.files = (await (await fetch("../img/room/files.json", { cache: "no-cache" })).json()).files || []; } catch { R.files = []; }
}
async function saveCfg() {
  const c = R.cfg;
  const ids = new Set();
  for (const it of c.items) {
    if (!/^[a-z0-9_]+$/.test(it.id || "")) return toast(`아이템 id '${it.id}'는 영문 소문자·숫자·_ 만 쓸 수 있어요`);
    if (ids.has(it.id)) return toast(`아이템 id '${it.id}'가 두 번 있어요`); ids.add(it.id);
    if (!it.name || !it.img || !RC.SUBS[it.cat]) return toast(`'${it.id}' 아이템의 이름·그림·분류를 채워 주세요`);
  }
  const sizes = c.sizes.slice().sort((a, b) => a[0] - b[0]);
  if (!sizes.length || sizes[0][0] !== 0) return toast("방 크기 기준의 첫 줄은 '읽은 책 0권'이어야 해요");
  const clean = c.items.map((it) => { const x = {}; Object.entries(it).forEach(([k, v]) => { if (v !== "" && v != null && !(typeof v === "number" && isNaN(v))) x[k] = v; }); return x; });
  await fs.setDoc(fs.doc(F.db, "site", "room"), { items: clean, sizes: RC.sizesForDb(sizes), sellRate: c.sellRate, charPrice: c.charPrice, updatedAt: Date.now() });
  R.dirty = false; R.saved = true; toast("저장했어요. 사이트에는 5분 안에 보여요");
  roomAdminView();
}

export async function roomAdminView() {
  if (!R.cfg) { app.replaceChildren(H("p", { class: "muted center" }, "불러오는 중…")); try { await loadCfg(); } catch (e) { return app.replaceChildren(H("p", { class: "center" }, F.errText(e))); } }
  const c = R.cfg, h = H;
  const sub = h("div", { class: "rm-tops rm-view" }, [["set", "아이템·설정"], ["rules", "방 기준 모음"], ["sizes", "가구 크기 가이드"]].map(([id, t]) =>
    h("button", { type: "button", class: "btn" + (R.view === id ? " primary" : ""), onclick: () => { R.view = id; roomAdminView(); } }, t)));
  if (R.view === "rules") return app.replaceChildren(sub, rulesView(c));
  if (R.view === "sizes") return app.replaceChildren(sub,
    h("div", { class: "note" }, "가구를 실제 치수(1칸 0.5m)로 그린 회색 모형이에요. 새 가구 그림의 크기를 정할 때 기준으로 써요. 기준 가구는 침대·독서 소파·의자예요."),
    h("iframe", { src: "size-guide/index.html?v=1", class: "rm-guide", title: "가구 크기 가이드" }),
    h("p", { class: "small" }, h("a", { href: "size-guide/index.html", target: "_blank", rel: "noopener" }, "새 창에서 크게 보기")));
  const saveBar = h("div", { class: "rm-save" + (R.dirty ? " on" : "") },
    h("span", null, R.dirty ? "저장하지 않은 변경이 있어요" : R.saved ? "저장된 설정을 쓰는 중" : "아직 저장한 적 없음 — 사이트는 기본값(room-catalog.js)을 써요"),
    h("button", { class: "btn", type: "button", disabled: !R.dirty, onclick: async () => { R.cfg = null; R.dirty = false; roomAdminView(); } }, "되돌리기"),
    h("button", { class: "btn primary", type: "button", disabled: !R.dirty, onclick: () => saveCfg().catch((e) => toast(F.errText(e))) }, "저장하기"));
  const mark = () => { R.dirty = true; saveBar.classList.add("on"); saveBar.firstChild.textContent = "저장하지 않은 변경이 있어요"; saveBar.querySelectorAll("button").forEach((b) => b.disabled = false); };

  // ---- 방 크기 기준 ----
  const sizeRows = c.sizes.map((row, i) => h("tr", null,
    h("td", null, h("input", { type: "number", min: "0", value: row[0], disabled: i === 0, style: "width:80px", oninput: (e) => { row[0] = Math.max(0, parseInt(e.target.value, 10) || 0); mark(); } }), " 권 이상"),
    h("td", null, h("select", { onchange: (e) => { row[1] = +e.target.value; mark(); } }, [6, 7, 8, 9, 10, 11, 12].map((n) => h("option", { value: n, selected: row[1] === n }, `${n} × ${n}`)))),
    h("td", null, i === 0 ? h("span", { class: "small muted" }, "처음 방") : h("button", { class: "btn", type: "button", onclick: () => { c.sizes.splice(i, 1); mark(); roomAdminView(); } }, "빼기"))));
  const sizeCard = h("section", { class: "card" }, h("h2", null, "방 크기 기준"),
    h("p", { class: "small muted" }, `읽은 책(한 책에서 문제 ${PT.POLICY.readRule.minQ}개 이상, 정답률 ${PT.POLICY.readRule.minPct}% 이상) 수로 방이 넓어져요. 가장 큰 방은 10×10이에요. 10×10 다음에는 새 공간(방)을 추가하는 방식으로 넓힐 계획이에요.`),
    h("table", { class: "rm-tbl" }, h("thead", null, h("tr", null, h("th", null, "읽은 책"), h("th", null, "방 크기"), h("th", null, ""))), h("tbody", null, sizeRows)),
    h("div", { class: "bar", style: "margin-top:8px" },
      h("button", { class: "btn", type: "button", onclick: () => { const last = c.sizes[c.sizes.length - 1]; c.sizes.push([last[0] + 5, Math.min(10, last[1] + 1)]); mark(); roomAdminView(); } }, "+ 기준 줄 추가")),
    h("h3", { style: "margin-top:16px" }, "캐릭터 추가"),
    h("p", { class: "small muted" }, "처음 6×6 방은 캐릭터 1명이고, 방이 한 칸 넓어질 때마다 2명씩 더 데려올 수 있어요 (7×7 → 3명, 8×8 → 5명 … 12×12 → 13명). 한 명 더 데려올 때마다 아래 포인트를 써요."),
    h("label", { class: "small" }, "캐릭터 한 명 값 ", h("input", { type: "number", min: "0", step: "10", value: c.charPrice, style: "width:90px", oninput: (e) => { c.charPrice = Math.max(0, parseInt(e.target.value, 10) || 0); mark(); } }), " P"));

  // ---- 아이템 ----
  const items = c.items;
  const list = items.filter((it) => R.top === "all" || (RC.SUBS[it.cat] && RC.SUBS[it.cat].top === R.top));
  const pick = items.find((x) => x.id === R.pick);
  const tbl = h("table", { class: "rm-tbl items" },
    h("thead", null, h("tr", null, ["그림", "이름 (id)", "분류", "가격", "살 수 있는 단계", "크기", "처음 줌", "가게"].map((t) => h("th", null, t)))),
    h("tbody", null, list.map((it) => { const sub = RC.SUBS[it.cat] || {}; const pl = RC.placeOf(it);
      return h("tr", { class: R.pick === it.id ? "sel" : null, onclick: () => { R.pick = it.id; roomAdminView(); } },
        h("td", null, h("img", { src: IMG(it.img), alt: "", class: "rm-thumb" })),
        h("td", null, h("b", null, it.name), h("br"), h("span", { class: "small muted" }, it.id)),
        h("td", null, `${sub.topName || "?"} › ${sub.name || it.cat}`),
        h("td", null, it.price ? `${fmtP(it.price)}P` : "무료"),
        h("td", null, RC.stageText(it.level || 0)),
        h("td", null, ["floor", "flat", "pet"].includes(pl) ? `${it.w || 1}×${it.h || 1}칸` : pl === "wall" || pl === "cover" ? "벽" : "—"),
        h("td", null, it.starter ? `${it.starter}개` : ""),
        h("td", null, it.hidden ? h("span", { class: "pill bad" }, "숨김") : h("span", { class: "pill" }, "보임"))); })));
  const itemCard = h("section", { class: "card" },
    h("div", { class: "lg-head" }, h("h2", null, `아이템 ${items.length}개`),
      h("button", { class: "btn primary", type: "button", onclick: () => {
        const sub = R.top !== "all" ? RC.CATS.find((x) => x.id === R.top).subs[0].id : "bed";
        let id = "item_" + (items.length + 1); while (items.some((x) => x.id === id)) id += "_";
        items.push({ id, name: "새 아이템", cat: sub, price: 100, level: 0, img: "", w: 2, h: 2, dw: 1, lift: 3, hidden: true, _new: true });
        R.pick = id; mark(); roomAdminView(); } }, "+ 아이템 추가")),
    h("div", { class: "rm-tops" }, [{ id: "all", name: "전체" }, ...RC.CATS].map((x) => h("button", { type: "button", class: "btn" + (R.top === x.id ? " primary" : ""), onclick: () => { R.top = x.id; roomAdminView(); } },
      x.name, " ", h("span", { class: "small" }, String(x.id === "all" ? items.length : items.filter((it) => RC.SUBS[it.cat] && RC.SUBS[it.cat].top === x.id).length))))),
    h("div", { class: "rm-split" }, h("div", { class: "tbl-wrap" }, tbl), pick ? itemForm(pick, mark) : h("div", { class: "card muted small" }, "표에서 아이템을 누르면 여기서 고칠 수 있어요.")));

  // ---- 분류 안내 ----
  const catCard = h("section", { class: "card" }, h("h2", null, "분류 (사이트 가게와 같아요)"),
    h("div", { class: "rm-cats" }, RC.CATS.map((x) => h("div", null, h("b", null, x.name), h("ul", { class: "small" }, x.subs.map((s) => h("li", null, `${s.name} — ${PLACE_TEXT[s.place]}`)))))),
    h("p", { class: "small muted" }, "분류를 늘리거나 바꾸려면 Claude에게 말해 주세요 (room-catalog.js 의 CATS, 사이트와 백오피스가 함께 써요)."));

  app.replaceChildren(sub,
    h("div", { class: "note" }, "아이들이 포인트로 사는 방 꾸미기 아이템과 방 크기 기준이에요. 아래에서 고친 뒤 '저장하기'를 누르면 사이트 가게에 바로(5분 안) 반영돼요. 새 그림 파일은 Claude가 img/room/ 에 올리고, 여기서는 파일 이름을 골라요."),
    saveBar, itemCard, sizeCard, catCard, retroCard());
}
const PLACE_TEXT = { floor: "바닥에 놓는 가구", flat: "바닥에 까는 것 (가구와 겹쳐도 됨)", wall: "벽에 거는 것", cover: "창문 위에 다는 것", floortex: "바닥 전체를 바꿈", walltex: "벽 전체를 바꿈", avatar: "캐릭터 그림을 바꿈 (머리·옷)", pet: "바닥 한 칸, 살짝 움직임" };

function itemForm(it, mark) {
  const h = H, pl = RC.placeOf(it);
  const set = (k, v) => { it[k] = v; mark(); };
  const num = (k, label, step, hint) => h("label", { class: "f" }, label, h("input", { type: "number", step: step || "1", value: it[k] ?? "", oninput: (e) => set(k, e.target.value === "" ? undefined : Number(e.target.value)) }), hint ? h("small", { class: "muted" }, hint) : null);
  const files = h("datalist", { id: "rmFiles" }, R.files.map((f) => h("option", { value: f })));
  const prev = h("img", { src: it.img ? IMG(it.img) : "", alt: "", class: "rm-prev" });
  const floorish = ["floor", "flat", "pet"].includes(pl), wallish = pl === "wall" || pl === "cover";
  return h("div", { class: "card rm-form" },
    h("div", { class: "lg-head" }, h("h2", null, it.name || it.id),
      h("button", { class: "btn danger", type: "button", onclick: () => { if (!confirm(`'${it.name}' 아이템을 지울까요?\n이미 산 아이들의 방에서도 사라져요. 가게에서만 빼려면 '가게에서 숨기기'를 쓰세요.`)) return; R.cfg.items = R.cfg.items.filter((x) => x !== it); R.pick = null; mark(); roomAdminView(); } }, "지우기")),
    prev,
    h("label", { class: "f" }, "id (영문 소문자·숫자·_, 저장 뒤에는 바꾸지 마세요)", h("input", { value: it.id, disabled: !it._new, oninput: (e) => { R.pick = e.target.value.trim(); set("id", e.target.value.trim()); } })),
    h("label", { class: "f" }, "이름", h("input", { value: it.name || "", oninput: (e) => set("name", e.target.value) })),
    h("label", { class: "f" }, "분류", h("select", { onchange: (e) => { set("cat", e.target.value); roomAdminView(); } },
      RC.CATS.map((x) => h("optgroup", { label: x.name }, x.subs.map((s) => h("option", { value: s.id, selected: it.cat === s.id }, `${x.name} › ${s.name}`)))))),
    h("div", { class: "rm-2" },
      num("price", "가격 (P)", "10"),
      h("label", { class: "f" }, "살 수 있는 단계", h("select", { onchange: (e) => set("level", +e.target.value) }, RC.STAGE_NAMES.map((nm, i) => h("option", { value: i, selected: (it.level || 0) === i }, RC.stageText(i)))))),
    h("label", { class: "f" }, "그림 파일 (img/room/)", h("input", { list: "rmFiles", value: it.img || "", oninput: (e) => { set("img", e.target.value.trim()); prev.src = IMG(e.target.value.trim()); } }), files),
    pl === "floor" ? h("label", { class: "f" }, "뒷모습 그림 (의자처럼 4방향일 때만)", h("input", { list: "rmFiles", value: it.back || "", oninput: (e) => set("back", e.target.value.trim() || undefined) })) : null,
    floorish ? h("div", { class: "rm-2" }, num("w", "폭 칸 수 (0.5m)", "1", "오른쪽 아래 방향"), num("h", "깊이 칸 수 (0.5m)", "1", "왼쪽 아래 방향")) : null,
    floorish || wallish ? h("div", { class: "rm-2" }, num("dw", "그림 너비 (바닥 1칸=1)", "0.01"), floorish ? num("lift", "그림 내리기 (px)", "1") : num("hm", "거는 높이 (m)", "0.01")) : null,
    h("div", { class: "rm-2" }, num("starter", "처음부터 주는 개수 (팔 수 없음)", "1")),
    h("label", { class: "f" }, "설명 (가게에 보임, 없어도 됨)", h("input", { value: it.desc || "", oninput: (e) => set("desc", e.target.value || undefined) })),
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!it.hidden, onchange: (e) => set("hidden", e.target.checked || undefined) }), "가게에서 숨기기 (이미 가진 아이는 그대로 써요)"));
}

/* ---------- 방 기준 모음 (읽기 전용): 사이트가 실제로 쓰는 값(points.js POLICY, 저장된 방 크기)에서 바로 만든다 ---------- */
export function rulesView(c) {
  const h = H, P = PT.POLICY, rr = P.readRule;
  const sec = (title, ...kids) => h("section", { class: "card" }, h("h2", null, title), ...kids);
  const ul = (...li) => h("ul", { class: "rm-rules" }, li.map((x) => h("li", null, x)));
  const tbl = (head, rows) => h("table", { class: "rm-tbl" }, h("thead", null, h("tr", null, head.map((t) => h("th", null, t)))), h("tbody", null, rows.map((r) => h("tr", null, r.map((t) => h("td", null, t))))));
  const sizes = c.sizes.slice().sort((a, b) => a[0] - b[0]);
  const st = P.streak;
  return h("div", null,
    h("div", { class: "note" }, "아이들 '내 방'에 쓰이는 기준을 한곳에 모았어요. 숫자는 사이트가 지금 쓰는 값에서 바로 읽어 와요. 방 크기는 '아이템·설정'에서, 나머지 숫자는 Claude에게 말하면 바꿔요(points.js)."),
    sec("누가 쓰나요",
      ul("로그인한 아이만 '내 방'이 있어요. 로그인하지 않으면 '내 방' 탭과 포인트가 보이지 않아요.",
        "한 계정의 사용자(아이)마다 방, 포인트, 가진 물건이 따로 있어요.",
        "학부모 화면에는 방에서 보낸 시간을 보여 주지 않아요.")),
    sec("포인트 받기",
      h("p", { class: "small muted" }, `한 번에 문제를 ${P.minQ}개 이상 푼 판에서만 포인트를 계산해요. ${P.minQ}개보다 적게 푼 판은 포인트가 없고, 시도 횟수와 꾸준함 기록에도 세지 않아요. ${P.minQ}개 이상 풀었다면 챕터마다 아래 기준으로 계산해요. 정답률은 10% 단위로 내림해요(예: 3문제 중 2개 = 66% → 60%).`),
      tbl(["첫 시도 정답률", "포인트"], [...P.firstTry.map(([pct, pt]) => [`${pct}%${pct < 100 ? " 이상" : ""}`, `${pt}P`]), [`${P.firstTry[P.firstTry.length - 1][0]}% 미만`, "0P"]]),
      ul(`두 번째 시도: (이번 정답률을 첫 시도에서 받았다면 받았을 포인트) − (첫 시도에서 받은 포인트) − ${P.secondPenalty}P. 0보다 작으면 0P.`,
        "예) 첫 시도 70%(10P) → 두 번째 90%(20P): 20 − 10 − 5 = 5P / 첫 시도 60%(0P) → 두 번째 90%: 20 − 0 − 5 = 15P",
        "세 번째 시도부터: 0P (문제는 계속 풀 수 있어요).",
        "'틀린 문제만 다시 풀기'는 시도로 세지 않고 포인트도 없어요.",
        `꾸준함 보너스: 하루에 1챕터 이상 풀면 그날을 연속 기록으로 세요. ${st.bonus.map(([d, p]) => `${d}일 연속 +${p}P`).join(", ")}.${st.repeat ? ` ${st.repeat}일마다 다시 세요(예: ${st.repeat + st.bonus[0][0]}일째 +${st.bonus[0][1]}P).` : ""} 하루를 빠지면 연속 기록만 처음부터 다시 세요.`,
        P.dailyMax > 0 ? `하루에 받을 수 있는 포인트는 보너스를 합쳐 최대 ${P.dailyMax}P예요.` : "하루에 받을 수 있는 포인트 한도는 없어요.",
        "책을 다 읽은 보너스는 없어요. 문제 푸는 시간 제한도 없고, 틀려도 포인트를 깎지 않아요.",
        "지난 기록은 같은 정책으로 다시 계산해 소급 지급해요(아이템·설정 맨 아래).")),
    sec("읽은 책",
      ul(`한 책에서 문제를 ${rr.minQ}개 이상 풀고 정답률이 ${rr.minPct}% 이상이면 '읽은 책' 1권이에요.`,
        `한 판에 ${rr.minQ}문제 이상 풀어 ${rr.minPct}% 이상 맞혀도 되고, 챕터별로 나눠 푼 판을 합쳐서 서로 다른 문제 ${rr.minQ}개 이상을 처음 풀 때 ${rr.minPct}% 이상 맞혀도 돼요. 같은 문제를 다시 푼 것은 세지 않아요.`,
        "'틀린 문제만 다시 풀기'는 기록에 남지 않아서 세지 않아요.",
        "읽은 책 수는 방 크기를 정해요.")),
    sec("방 크기",
      tbl(["읽은 책", "방 크기"], sizes.map(([need, size], i) => [i === 0 ? "처음" : `${need}권`, `${size} × ${size}`])),
      ul("방 한 칸(바닥 타일 1장)은 1m × 1m, 벽 높이는 2.3m예요. 가구는 실제 크기로 놓여요.",
        "방이 커져도 화면의 방 틀 크기는 그대로예요. 처음엔 방 전체가 보이고, +/−로 4×4 방이 틀을 꽉 채우는 배율까지 확대할 수 있어요. 확대하면 끌어서 보는 곳을 옮겨요.",
        "10×10 다음에는 새 공간(방)을 추가하는 방식으로 넓힐 계획이에요.")),
    sec("사기와 꾸미기",
      ul("아이템 칸 밑의 '구매하기'로 사요. 포인트가 모자라거나 아직 살 수 없는 단계면 누를 수 없어요. 살 때 확인 창이 떠요.",
        "가진 아이템에만 '배치' 버튼이 있어요. 가진 개수는 칸 오른쪽 위에 보여요.",
        "팔기(되팔기)는 없어요.",
        "평소에는 방을 구경만 하고, 빈 바닥을 누르면 아이가 걸어가요. 방 왼쪽 아래 '꾸미기'를 눌러야 가구를 옮길 수 있어요. 가구를 누르면 옆에 '돌리기'와 '넣기'가 나와요. 다 꾸미면 '완료'.",
        "방이 줄어들어 놓을 자리가 없는 가구는 목록으로 돌아가요.",
        "목록 오른쪽 위 '전체 / 보유중'으로 가진 것만 볼 수 있어요.")),
    sec("단계",
      ul("아이템마다 살 수 있는 단계가 있어요. 단계(씨앗·새싹·떡잎…)는 포인트가 아니라 모은 별과 '처음 맞힌 문제 수'로 정해요. 자세한 숫자는 '기준' 탭에 있어요.")),
    sec("시험 모드",
      ul("관리자 계정(admins 문서가 있는 계정)의 '최상빈' 사용자만 시험 모드예요.",
        "단계·포인트와 상관없이 살 수 있고 포인트는 줄지 않아요. 확인 창도 뜨지 않아요.",
        "방 크기 칩(예: 4×4 ▾)을 누르면 6×6~12×12를 직접 고를 수 있어요. 고른 크기는 그 브라우저에만 기억돼요.")),
    sec("다음에 할 것",
      ul("펫: 방 크기가 어느 정도 정해진 뒤, 비싼 아이템으로 추가해요.",
        "친구 방 구경하기, 책 스티커 도감(액자에 걸기)은 아직 없어요.")),
    h("button", { type: "button", class: "btn", onclick: () => { R.view = "set"; roomAdminView(); scrollTo(0, 0); } }, "← 아이템·설정으로 돌아가기"));
}

/* ---------- 포인트 소급 지급 ---------- */
function retroCard() {
  const h = H, r = R.retro;
  const card = h("section", { class: "card" }, h("h2", null, "포인트 소급 지급 (예전 풀이 기록)"),
    h("p", { class: "small muted" }, "새 포인트 정책으로 모든 사용자의 풀이 기록을 처음부터 다시 계산해요. 예전 기록에는 챕터별 결과가 없어서, 챕터마다 낸 문제 수는 사이트의 문제 고르는 방식으로 다시 계산하고 틀린 문제는 문제 id로 챕터를 찾아요. 같은 계산을 여러 번 해도 결과는 같아요(두 번 주지 않음). 지급할 사용자를 고르고, 이미 쓴 포인트를 없던 걸로 할지 정해요."));
  if (!r) { card.append(h("button", { class: "btn primary", type: "button", onclick: async (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = "계산하는 중…"; try { await computeRetro(); } catch (x) { toast(F.errText(x)); } roomAdminView(); } }, "지급 예정 목록 계산하기")); return card; }
  const left = (x) => Math.max(0, x.after - (r.free ? 0 : x.spent));
  card.append(
    h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!r.free, onchange: (e) => { r.free = e.target.checked; roomAdminView(); } }),
      "이미 쓴 포인트는 없던 걸로 하기 (산 물건은 그대로 두고, 남는 포인트 = 다시 계산한 포인트)"),
    h("div", { class: "tbl-wrap" }, h("table", { class: "rm-tbl" },
    h("thead", null, h("tr", null, ["지급", "회원", "사용자", "푼 판", "지금 받은 P", "다시 계산한 P", "쓴 P", "지급 뒤 남는 P", "읽은 책 → 방", "기록 종류", ""].map((t) => h("th", null, t)))),
    h("tbody", null, r.rows.map((x) => h("tr", null,
      h("td", null, x.done ? "" : h("input", { type: "checkbox", checked: !!x.pick, "aria-label": `${x.name} 지급`, onchange: (e) => { x.pick = e.target.checked; roomAdminView(); } })),
      h("td", null, x.email), h("td", null, x.name), h("td", null, x.plays),
      h("td", null, fmtP(x.before)), h("td", null, h("b", null, fmtP(x.after))), h("td", null, fmtP(x.spent)), h("td", null, h("b", null, fmtP(left(x)))),
      h("td", null, `${x.read}권 → ${x.size}×${x.size}`),
      h("td", { class: "small" }, `정확 ${x.how.exact + x.how.saved} · 다시 계산 ${x.how.split} · 일부 짐작 ${x.how.guess}${x.how.nobook ? ` · 내린 책 ${x.how.nobook}` : ""}`),
      h("td", null, x.done ? h("span", { class: "pill" }, "지급함") : x.retroAt ? h("span", { class: "small muted" }, `예전 지급 ${new Date(x.retroAt).toLocaleDateString("ko-KR")}`) : "")))))),
    h("div", { class: "bar", style: "margin-top:10px" },
      h("button", { class: "btn", type: "button", onclick: () => { R.retro = null; roomAdminView(); } }, "다시 계산"),
      h("button", { class: "btn primary", type: "button", disabled: !r.rows.some((x) => x.pick && !x.done), onclick: async (e) => {
        const go = r.rows.filter((x) => x.pick && !x.done);
        if (!confirm(`${go.map((x) => `${x.name} ${fmtP(left(x))}P`).join(", ")} — 이대로 포인트를 바꿀까요?${r.free ? "\n(이미 쓴 포인트는 없던 걸로 해요)" : ""}`)) return;
        e.currentTarget.disabled = true;
        try { for (const x of go) { await fs.updateDoc(fs.doc(F.db, "accounts", x.uid, "profiles", x.pid), { pts: { ...x.pts, spent: r.free ? 0 : x.spent, retro: { ...x.pts.retro, freeSpent: r.free ? x.spent : 0 } } }); x.done = true; } toast("지급했어요"); }
        catch (y) { toast(F.errText(y)); }
        roomAdminView(); } }, "고른 사용자에게 지급하기")));
  return card;
}
async function computeRetro() {
  const books = {}, list = ((await (await fetch("../data/books.json", { cache: "no-cache" })).json()).books) || [];
  const getBook = async (id) => {
    if (id in books) return books[id];
    let a = null, b = null;
    try { const r = await fetch(`../data/books/${encodeURIComponent(id)}.json`, { cache: "no-cache" }); if (r.ok) a = await r.json(); } catch {}
    try { const s = await fs.getDoc(fs.doc(F.db, "site_books", id)); if (s.exists()) b = s.data(); } catch {}
    return (books[id] = b && (!a || (b.updatedAt || 0) > (a.updatedAt || 0)) ? b : a);
  };
  const live = {}; try { const s = await fs.getDoc(fs.doc(F.db, "site", "index")); Object.assign(live, s.exists() ? s.data().books || {} : {}); } catch {}
  const siteBooks = list.map((b) => { const o = live[b.id]; return o && (o.updatedAt || 0) > (b.updatedAt || 0) ? (o.hidden ? null : { ...b, ...o }) : b; }).filter(Boolean);
  const accs = (await fs.getDocs(fs.collection(F.db, "accounts"))).docs;
  const rows = [];
  for (const a of accs) {
    const profs = (await fs.getDocs(fs.collection(F.db, "accounts", a.id, "profiles"))).docs;
    for (const p of profs) {
      const plays = (await fs.getDocs(fs.collection(F.db, "accounts", a.id, "profiles", p.id, "plays"))).docs.map((d) => d.data());
      for (const pl of plays) await getBook(pl.bookId);
      const { st, how } = PT.replayAll(plays, books);
      const old = PT.normPts(p.data().pts);
      const pts = { ...st, retro: { at: Date.now(), before: old.total || 0, after: st.total } };
      const read = PT.readCount(plays);
      rows.push({ uid: a.id, pid: p.id, email: (a.data().email || a.id).replace(/(.{3}).*(@.*)/, "$1…$2"), name: p.data().name, plays: plays.length,
        before: old.total || 0, after: st.total, spent: old.spent || 0, pick: false, how, read, size: PT.roomSize(read, R.cfg.sizes), retroAt: old.retro && old.retro.at, pts });
    }
  }
  R.retro = { rows };
}
