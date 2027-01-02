import * as F from "./fb.js?v=20261204e";
import * as PT from "./points.js?v=20261220b";
import { roomView } from "./room.js?v=20261220w";
import * as RC from "./room-catalog.js?v=20261220w";
import * as DY from "./diary.js?v=20261218h";
const LANGS = {ko:"한글", en:"영어"};
// 글자 수준 tl(1~5): 도서DB가 본문 전체 글자 수로 매긴 내부 값. 화면에는 보이지 않고 추천·다음에 읽을 책에만 쓴다.
const avgTl = list => { const v = list.map(b=>b&&b.tl).filter(Boolean); return v.length ? v.reduce((s,x)=>s+x,0)/v.length : 0; };
// 읽던 책과 같은 수준이거나 한 단계 위면 1, 한 단계 아래나 두 단계 위면 0.5, 그 밖은 0 (모르면 0.5)
const tlFit = (b, target) => { if (!b.tl || !target) return 0.5; const d = b.tl - Math.round(target); return d===0||d===1 ? 1 : d===-1||d===2 ? 0.5 : 0; };
// 읽기 단계: 백오피스에서 정한 값(level 1~4)이 있으면 그걸, 없으면 책 쪽수로 정한다
const LEVELS = {1:"1단계", 2:"2단계", 3:"3단계", 4:"4단계"};
const LEVEL_PAGES = {1:"60쪽까지", 2:"61~100쪽", 3:"101~140쪽", 4:"141쪽부터"};
const bookPages = b => (b.chapters||[]).reduce((s,c)=>s+(+c.pages||0),0);
function levelOf(b){ const v = +b.level; if (v>=1 && v<=4) return v; const p = bookPages(b); if (!p) return 0; return p<=60 ? 1 : p<=100 ? 2 : p<=140 ? 3 : 4; }
// 교과 연계: "2-1 국어 수록, 3-1 사회 연계"처럼 쉼표로 (백오피스 도서 탭에서 넣음)
const currOf = b => (Array.isArray(b.curr) ? b.curr : String(b.curr||"").split(",")).map(s=>String(s).trim()).filter(Boolean);
const NUMS = ["①","②","③","④"];
const app = document.getElementById("app");

const S = { books:null, loadErr:"", filter:{lang:"all", level:"all", curr:false, q:"", sort:"popular"}, bookCache:{}, play:null, sel:null };

/* ---------- 도우미 ---------- */
function h(tag, attrs, ...kids){
  const el = document.createElement(tag);
  if (attrs) for (const [k,v] of Object.entries(attrs)){
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)){ if (c == null || c === false) continue; el.append(c instanceof Node ? c : document.createTextNode(String(c))); }
  return el;
}
const store = {
  get(k){ try{ return JSON.parse(localStorage.getItem("chaekoreum:"+k)); }catch{ return null; } },
  set(k,v){ try{ localStorage.setItem("chaekoreum:"+k, JSON.stringify(v)); }catch{} },
};

/* ---------- 계정 · 사용자 · 독서 기록 (Firebase: accounts/{uid}/profiles/{p1~p5}/plays) ---------- */
// A.user = 로그인한 계정, A.profiles = 그 계정의 사용자(최대 5명), A.cur = 지금 고른 사용자, A.plays = 그 사용자의 푼 기록(오래된 것부터)
const A = { inited:false, user:null, account:null, legal:null, profiles:[], cur:null, plays:[], busy:false };
const AVATARS = [1,2,3,4,5,6,7,8,9,10,11,12];
const MAX_PROFILES = 5;
const profile = () => A.cur;
const playLog = () => A.cur ? A.plays : [];
// 문제를 끝까지 푼 책 = 읽은 책
function readBookIds(){
  const ids = new Set(playLog().map(x=>x.bookId));
  Object.keys(solved()).forEach(id=>ids.add(id));
  return ids;
}
// 처음으로 맞힌 문제 (오답노트·읽은 책·단계 계산에 씀)
function solved(){ const v = A.cur && A.cur.solved; return v && typeof v==="object" ? v : {}; }
const solvedCount = () => Object.values(solved()).reduce((s,ids)=>s + (Array.isArray(ids)?ids.length:0), 0);
// 포인트: 챕터 첫 시도 정답률로 받는다 (정책 숫자는 points.js 의 POLICY). 사용자 문서의 pts 필드
const ptsState = () => PT.normPts(A.cur && A.cur.pts);
// 남은 포인트 = 받은 포인트 − 가게에서 쓴 포인트
const points = () => PT.balanceOf(A.cur && A.cur.pts);
// 방 크기를 정하는 '읽은 책' = 문제가 있는 모든 챕터를 한 번 이상 푼 책 (사이트에 있는 책만)
const roomReadCount = () => PT.readCount(playLog());
// 방 설정 (아이템·가격·방 크기 기준): 백오피스가 고친 Firestore site/room, 없으면 room-catalog.js 기본값. 5분에 한 번만 다시 읽음
async function roomConfig(){
  if (S.roomCfg && Date.now() - S.roomCfgAt < 300000) return S.roomCfg;
  let d = null;
  try{ if (F.READY && F.db){ const s = await F.fs.getDoc(F.fs.doc(F.db, "site", "room")); d = s.exists() ? s.data() : null; } }catch{}
  S.roomCfg = RC.normConfig(d); S.roomCfgAt = Date.now();
  return S.roomCfg;
}
// 별: 한 번 풀 때 맞힌 비율로 90% 이상 3개, 70% 이상 2개, 40% 이상 1개
const starsOf = (score, total) => { if (!total) return 0; const r = score/total; return r >= .9 ? 3 : r >= .7 ? 2 : r >= .4 ? 1 : 0; };
// 책마다 가장 마지막으로 푼 판의 별 (틀린 문제 다시 풀기는 기록에 없어서 빠진다). 모은 별 = 책별 마지막 별의 합
function bookStars(){ const m = {}; playLog().forEach(x=>{ if (x && x.bookId && x.total) m[x.bookId] = starsOf(x.score||0, x.total); }); return m; }
const totalStars = (ids) => { const m = bookStars(); return Object.entries(m).filter(([id])=>!ids || ids.has(id)).reduce((s,[,n])=>s+n, 0); };
const starRow = (n, cls) => h("span",{class:"star-row"+(cls?" "+cls:""),role:"img","aria-label":`별 ${n}개`}, [0,1,2].map(i=>h("i",{class:i<n?"on":null,"aria-hidden":"true"},"★")));
function wrongNote(){ const v = A.cur && A.cur.wrong; return v && typeof v==="object" ? v : {}; }
// 단계: 별과 '처음 맞힌 문제 수'를 둘 다 넘어야 올라가요 (포인트 정책이 바뀌어도 단계 기준은 예전 그대로 맞힌 문제 수). Lv: 그 단계에 들어간 뒤 읽은 책 10권마다 1씩 (기준 탭 admin/guide.js 와 같게)
const STAGES = [[0,0,"씨앗"],[30,270,"새싹"],[90,810,"떡잎"],[210,1890,"잎새"],[390,3120,"꽃송이"],[600,4800,"열매"],[800,6400,"꿈나무"],[1100,8500,"큰나무"],[1500,11000,"아름드리"]];
const LV_BOOKS = 10;
function stageOf(stars, pts){ let i = 0; STAGES.forEach(([s,p],k)=>{ if (stars>=s && pts>=p) i = k; }); return i; }
// 단계마다 처음 들어간 때의 읽은 권수를 사용자 문서(stageAt)에 남겨 두고, 그 뒤로 읽은 권수로 Lv를 센다
function growth(stars, pts, nRead){
  const n = stageOf(stars, pts), cur = A.cur;
  const at = cur && cur.stageAt && typeof cur.stageAt==="object" ? {...cur.stageAt} : {};
  if (cur && typeof at[n] !== "number"){ at[n] = n===0 ? 0 : nRead; cur.stageAt = at; saveProfile({stageAt:at}); }
  const since = Math.max(0, nRead - (at[n]||0));
  return {stage:n, name:STAGES[n][2], lv:Math.floor(since/LV_BOOKS)+1};
}
const growthText = (g) => `[${g.stage}단계] ${g.name} Lv.${g.lv}`;
function avatarEl(p, cls){
  const n = (p && p.avatar) || 1;
  const el = h("span",{class:"avatar "+(cls||"")}, h("span",{class:"ini"}, ((p&&p.name)||"?").slice(0,1)));
  const img = h("img",{alt:""}); img.addEventListener("error", ()=>img.remove()); img.src = `img/avatar/avatar_${String(n).padStart(2,"0")}.webp`;
  el.prepend(img);
  return el;
}
function shuffle(a){ a=a.slice(); for (let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function coverEl(b, opt){
  const c = h("div",{class:"cover"}, b.cover ? h("img",{src:b.cover+(b.updatedAt?"?v="+b.updatedAt:""), alt:b.title+" 표지", loading:"lazy"}) : h("span",null,b.title));
  if (opt && opt.fav) c.append(favBtn(b));
  return c;
}
/* ---------- 즐겨찾기 (사용자마다: [{id, at}], 나중에 넣은 책이 앞) ---------- */
function favList(){ const v = A.cur && A.cur.favs; return Array.isArray(v) ? v.filter(x=>x && x.id) : []; }
const isFav = id => favList().some(x=>x.id===id);
function toggleFav(id){
  const list = favList(); const on = !list.some(x=>x.id===id);
  A.cur.favs = on ? [{id, at:Date.now()}, ...list] : list.filter(x=>x.id!==id);
  saveProfile({favs:A.cur.favs});
  return on;
}
const FAV_SVG = {
  get add(){ return svg('<circle cx="12" cy="12" r="10" fill="#fff" stroke="#1F5D3A"/><path d="M12 7.5v9M7.5 12h9" stroke="#1F5D3A"/>'); },
  get on(){ return svg('<circle cx="12" cy="12" r="10" fill="#1F5D3A" stroke="#1F5D3A"/><path d="M12 17.2s-4.6-2.9-4.6-6.1c0-1.4 1.1-2.5 2.4-2.5.9 0 1.7.5 2.2 1.3.5-.8 1.3-1.3 2.2-1.3 1.3 0 2.4 1.1 2.4 2.5 0 3.2-4.6 6.1-4.6 6.1z" fill="#F7C948" stroke="#F7C948" stroke-width="1"/>'); },
};
function favBtn(b){
  const btn = h("button",{type:"button",class:"fav"});
  const draw = () => { const on = isFav(b.id);
    btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", on ? `${b.title} 즐겨찾기 빼기` : `${b.title} 즐겨찾기에 추가`);
    btn.replaceChildren(safeImg(on ? "img/fav-on.png?v=3" : "img/fav-add.png?v=2", {class:"fav-img","aria-hidden":"true"}), on ? FAV_SVG.on : FAV_SVG.add); };
  btn.addEventListener("click", e=>{ e.preventDefault(); e.stopPropagation();
    if (!profile()){ toast("로그인하면 즐겨찾기를 모을 수 있어요"); return openAuth("login"); }
    const on = toggleFav(b.id);
    document.querySelectorAll(`.fav[data-id="${CSS.escape(b.id)}"]`).forEach(x=>x.__draw && x.__draw());
    toast(on ? "즐겨찾기에 추가되었습니다" : "즐겨찾기에서 뺐어요");
    if (!on && location.hash.startsWith("#shelf")) shelfView(); });
  btn.dataset.id = b.id; btn.__draw = draw; draw();
  return btn;
}
let toastTimer = null;
function toast(msg){
  let t = document.getElementById("toast");
  if (!t){ t = h("div",{id:"toast",class:"toast",role:"status","aria-live":"polite"}); document.body.append(t); }
  t.textContent = msg; t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>t.classList.remove("show"), 1800);
}
function show(...nodes){ app.replaceChildren(...nodes.flat(Infinity).filter(n => n != null && n !== false)); }
// 아이콘 (단순한 선 그림)
const svg = (d, extra) => { const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra||""}>${d}</svg>`; return t.content.firstChild; };
const ICONS = {
  get search(){ return svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'); },
  get book(){ return svg('<path d="M2 5.5C4.5 4 8 4 12 6c4-2 7.5-2 10-.5V19c-2.5-1.5-6-1.5-10 .5-4-2-7.5-2-10-.5z"/><path d="M12 6v13.5"/>'); },
  get target(){ return svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M15 9l5-5M17 4h3v3"/>'); },
  get pen(){ return svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'); },
  get star(){ return svg('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>'); },
  get check(){ return svg('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>'); },
  get user(){ return svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'); },
};

// 책 목록은 메뉴를 옮길 때마다(15초에 한 번까지) 다시 확인해서, 새로 올린 책이 새로고침 없이 보이게 한다.
// 바뀐 게 없으면 서버가 304로 답해서 금방 끝난다. 이미 받은 목록이 있으면 실패해도 그대로 쓴다.
const BOOKS_TTL = 15000;
// 백오피스에서 고친 책(Firestore site/index · site_books/{id})이 정적 데이터보다 새것이면 그걸 쓴다. 숨김(hidden)으로 바꾼 책은 뺀다.
//  읽기 횟수를 아끼려고 목록 정보는 1분에 한 번만 다시 읽는다. 실패하면 정적 데이터만 쓴다.
const LIVE_TTL = 60000;
async function liveIndex(){
  if (!F.READY || !F.db) return null;
  if (S.live && Date.now() - S.liveAt < LIVE_TTL) return S.live;
  try{ const s = await F.fs.getDoc(F.fs.doc(F.db, "site", "index")); S.live = s.exists() ? (s.data().books || {}) : {}; S.liveAt = Date.now(); }
  catch{ if (!S.live) return null; }
  return S.live;
}
const LIVE_META = ["title","author","publisher","lang","level","curr","count","chapters","updatedAt"];
function overlay(list, live){
  if (!live) return list;
  return list.map(b=>{
    const o = live[b.id]; if (!o || !((o.updatedAt||0) > (b.updatedAt||0))) return b;
    if (o.hidden) return null;
    const m = {...b}; LIVE_META.forEach(k=>{ if (o[k] != null) m[k] = o[k]; }); return m;
  }).filter(Boolean);
}
async function loadBooks(){
  try{
    const r = await fetch("data/books.json", {cache:"no-cache"}); if (!r.ok) throw 0;
    const next = overlay((await r.json()).books || [], await liveIndex());
    const prev = new Map((S.books||[]).map(b=>[b.id, b.updatedAt]));
    for (const b of next) if (prev.has(b.id) && prev.get(b.id) !== b.updatedAt) delete S.bookCache[b.id];
    const changed = !S.books || S.books.length !== next.length || next.some(b=>prev.get(b.id) !== b.updatedAt);
    S.books = next; S.booksAt = Date.now(); S.loadErr = null;
    return changed;
  }catch{
    if (!S.books){ S.loadErr = "책 목록을 불러오지 못했어요. 잠시 후 다시 열어 주세요."; S.books = []; }
    return false;
  }
}
async function loadBook(id){
  if (S.bookCache[id]) return S.bookCache[id];
  const stat = fetch(`data/books/${encodeURIComponent(id)}.json`, {cache:"no-cache"}).then(r=>r.ok ? r.json() : null).catch(()=>null);
  const live = (F.READY && F.db) ? F.fs.getDoc(F.fs.doc(F.db, "site_books", id)).then(s=>s.exists() ? s.data() : null).catch(()=>null) : null;
  const [a, b] = await Promise.all([stat, live]);
  const pick = b && (!a || (b.updatedAt||0) > (a.updatedAt||0)) ? b : a;
  if (!pick || (pick === b && b.hidden)) throw new Error("not found");
  return (S.bookCache[id] = pick);
}

/* ---------- 라우팅 ---------- */
// #(홈) · #books · #shelf · #log · #book/<id> · #play/<id>/<all|장번호,…>/<문제 수>
async function route(){
  const raw = location.hash.replace(/^#\/?/,"");
  const [path, query] = raw.split("?");
  const parts = path.split("/").map(decodeURIComponent);
  const qs = new URLSearchParams(query||"");
  if (S.books == null || S.loadErr || Date.now() - (S.booksAt||0) > BOOKS_TTL) await loadBooks();
  if (parts[0]==="play" && location.hash.replace(/^#\/?/,"")!==raw) return; // 목록을 받는 사이 다른 화면으로 옮겼으면 문제를 내지 않는다
  window.scrollTo(0,0);
  const nav = parts[0]==="books"||parts[0]==="book" ? "books" : parts[0]==="shelf" ? "shelf" : parts[0]==="room" ? "room" : parts[0]==="log"||parts[0]==="diary" ? "log" : parts[0]==="play"||parts[0]==="account"||parts[0]==="terms"||parts[0]==="privacy" ? "" : "home";
  S.nav = nav; renderHeader(nav);
  // 푸는 중에 로그인하는 등 같은 화면을 다시 그릴 때는 고른 답을 그대로 두고 이어서 푼다
  if (playing() && location.hash===S.play.hash) return playView();
  document.body.classList.toggle("is-home", nav==="home");
  document.body.classList.toggle("is-room", nav==="room");
  if (!playing() && await resumePlay()) return; // 푸는 중에 새로고침했으면 풀던 문제를 되살리고 그만둘지 물어본다
  if (parts[0]==="account") return accountView();
  if (parts[0]==="terms" || parts[0]==="privacy") return legalView(parts[0]);
  if (parts[0]==="book" && parts[1]) return bookView(parts[1]);
  if (parts[0]==="play" && parts[1]) return startPlay(parts[1], parts[2]||"all", parseInt(parts[3],10)||0);
  if (parts[0]==="books"){ if (qs.has("q")) S.filter.q = qs.get("q"); if (qs.has("sort")) S.filter.sort = qs.get("sort"); return listView(); }
  if (parts[0]==="shelf") return shelfView();
  if (parts[0]==="room") return roomPage();
  if (parts[0]==="diary") return location.replace("#log/books");
  if (parts[0]==="log"){ if (["plays","wrong","books"].includes(parts[1])) S.logTab = parts[1]; else if (parts[1]==="bug") S.logTab = "books"; return logView(); }
  landingView();
}

/* ---------- 머리글: 로고 · 메뉴 · 가입하기/로그인 또는 사용자(아바타 + 이름) ---------- */
function renderHeader(active){
  const p = profile();
  // '내 방'은 사용자를 고른(로그인한) 아이에게만 보인다
  const nav = [["home","홈","#"],["books","도서목록","#books"],["shelf","내 책장","#shelf"], p ? ["room","내 방","#room"] : null,["log","독서기록","#log"]].filter(Boolean);
  document.getElementById("topNav").replaceChildren(...nav.map(([k,l,href])=>
    h("a",{href, class:"nav-a", "aria-current":active===k?"page":null}, l)));
  const box = document.getElementById("topUser");
  if (!A.inited) return box.replaceChildren();
  if (p) return box.replaceChildren(h("a",{class:"pt-chip",href:"#room","aria-label":`포인트 ${points()}P, 내 방으로 가기`}, h("span",{class:"pt-i","aria-hidden":"true"},"P"), h("b",null, points().toLocaleString("ko-KR"))), userMenu(p));
  if (A.user) return box.replaceChildren(h("button",{class:"btn primary sm",type:"button",onclick:()=>afterLogin()},
    F.providerOf(A.user)==="email" && !A.user.emailVerified ? "이메일 인증하기" : "사용자 고르기"));
  box.replaceChildren(h("div",{class:"auth-btns"},
    h("button",{class:"btn sm",type:"button",onclick:()=>openAuth("join")},"가입하기"),
    h("button",{class:"btn primary sm",type:"button",onclick:()=>openAuth("login")},"로그인")));
}
function userMenu(p){
  const wrap = h("div",{class:"um"});
  const btn = h("button",{class:"me",type:"button","aria-haspopup":"menu","aria-expanded":"false"}, avatarEl(p,"sm"), h("span",{class:"me-n"}, p.name), h("span",{class:"chev","aria-hidden":"true"}));
  const item = (label, fn) => h("button",{type:"button",role:"menuitem",onclick:()=>{ setOpen(false); fn(); }}, label);
  // 이 계정의 사용자 목록(아바타 + 이름) — 누르면 그 사용자로 바뀜
  const users = A.profiles.map(x=>h("button",{type:"button",role:"menuitemradio","aria-checked":String(x.id===p.id),class:"um-user"+(x.id===p.id?" on":""),
      onclick:async ()=>{ setOpen(false); if (x.id===p.id) return;
        // 푸는 중이었으면 그만두고 책 화면으로 (다른 사용자의 기록으로 들어가지 않게)
        const back = playing() ? `#book/${encodeURIComponent(S.play.book.id)}` : null;
        if (!await askLeave()) return;
        if (back) location.hash = back;
        selectProfile(x.id); }},
    avatarEl(x,"sm"), h("span",{class:"um-un"}, x.name), x.id===p.id ? h("span",{class:"um-now"},"지금") : null));
  const menu = h("div",{class:"um-menu",role:"menu",hidden:true},
    h("div",{class:"um-who"}, h("small",null, A.user && A.user.email)),
    h("div",{class:"um-users"}, users),
    A.profiles.length < MAX_PROFILES ? h("button",{type:"button",role:"menuitem",class:"um-add",onclick:async ()=>{ setOpen(false);
        const back = playing() ? `#book/${encodeURIComponent(S.play.book.id)}` : null;
        if (!await askLeave()) return;
        if (back) location.hash = back;
        openProfileForm(null); }},
      h("span",{class:"um-plus","aria-hidden":"true"},"+"), h("span",null,"사용자 추가하기")) : null,
    h("div",{class:"um-sep"}),
    item("도서 신청", ()=>openBookRequest()),
    item("계정 설정 · 사용자 관리", async ()=>{ if (await askLeave()) location.hash="account"; }),
    item("로그아웃", doLogout));
  const setOpen = on => { menu.hidden = !on; btn.setAttribute("aria-expanded", String(on)); wrap.classList.toggle("open", on); };
  btn.onclick = e => { e.stopPropagation(); setOpen(menu.hidden); };
  document.addEventListener("click", e=>{ if (!wrap.contains(e.target)) setOpen(false); });
  wrap.append(btn, menu);
  return wrap;
}
const openLogin = () => openAuth("login");

/* ---------- 첫 화면 (홈) ---------- */
const HEROES = ["img/hero-1.webp","img/hero-2.webp","img/hero-3.webp"];
let heroTimer = null;
function landingView(){
  const p = profile();
  // 읽은 책 기록을 한 번 불러와서, 책자람에 새로 들어온 책이 있으면 알려 준다
  if (p && !DY.loaded()) DY.ensureLoaded().then(()=>{ if (S.nav==="home" && DY.newBooks().length) landingView(); }).catch(()=>{});
  const read = readBookIds();
  const nRead = [...read].filter(id=>S.books.some(b=>b.id===id)).length;
  const lv = growth(totalStars(new Set(S.books.map(b=>b.id))), solvedCount(), nRead);
  const search = h("form",{class:"hero-search",role:"search",onsubmit:e=>{ e.preventDefault(); location.hash = "books?q="+encodeURIComponent(e.target.q.value.trim()); }},
    h("span",{class:"i","aria-hidden":"true"}, ICONS.search),
    h("input",{name:"q",type:"search",placeholder:"책 제목, 작가명으로 검색해 보세요.","aria-label":"책 검색"}),
    h("button",{type:"submit",class:"go-btn","aria-label":"검색"}, ICONS.search));
  // 배경 그림 3장을 천천히 바꿔 가며 보여 준다 (그림 파일이 없으면 하늘·풀밭 색으로 대신)
  const start = Math.floor(Math.random()*HEROES.length);
  const layers = HEROES.map((src,i)=>h("div",{class:"hero-bg"+(i===start?" on":""), style:`background-image:url(${src})`}));
  const hero = h("section",{class:"hero"},
    h("div",{class:"hero-bgs","aria-hidden":"true"}, layers),
    h("div",{class:"hero-main"},
      h("h1",{class:"hero-t"}, p
        ? (nRead ? [`${p.name}님,`, h("br"), "지금까지 ", h("em",null,`${nRead}권`), "을 읽었어요!"] : [`${p.name}님,`, h("br"), "첫 책을 골라 볼까요?"])
        : ["책을 읽고 문제를 풀면", h("br"), "생각이 ", h("em",null,"쑥쑥"), " 자라요!"]),
      search),
    h("aside",{class:"me-card"}, p
      ? [h("div",{class:"me-top"}, avatarEl(p,"lg"), h("div",null, h("b",{class:"me-name"},p.name), h("span",{class:"lv"},growthText(lv)))),
         h("div",{class:"me-stats"},
           h("div",null, h("span",{class:"si"},ICONS.book), h("div",null, h("small",null,"읽은 책"), h("b",null,`${nRead}권`))),
           h("div",null, h("span",{class:"si"},ICONS.target), h("div",null, h("small",null,"포인트"), h("b",null,`${points()}P`))),
           h("div",null, h("span",{class:"si star"},ICONS.star), h("div",null, h("small",null,"별"), h("b",null,`${totalStars(new Set(S.books.map(b=>b.id)))}개`))))]
      : [h("div",{class:"me-top"}, h("span",{class:"avatar lg guest"}, ICONS.user), h("div",null, h("b",{class:"me-name"},"반가워요!"), h("span",{class:"small muted"},"로그인하고 기록을 모아 보세요"))),
         h("div",{class:"me-btns"}, h("button",{class:"btn",type:"button",onclick:()=>openAuth("join")},"가입하기"), h("button",{class:"btn primary",type:"button",onclick:openLogin},"로그인"))]));
  clearInterval(heroTimer);
  let cur = start;
  heroTimer = setInterval(()=>{ if (!document.body.contains(hero)) return clearInterval(heroTimer);
    layers[cur].classList.remove("on"); cur=(cur+1)%layers.length; layers[cur].classList.add("on"); }, 9000);

  const books = S.books;
  // 추천 도서는 더보기 없이 5권만 (인기·신규는 10권 + 더보기 → 도서목록 인기순·최신순)
  const shelfRow = (icon, title, sort, list, empty, max=10, more=true) => h("section",{class:"shelf-row"},
    h("div",{class:"sr-h"}, safeImg(`img/icon-${sort}.png`, {class:"sr-i","aria-hidden":"true"}), h("h2",null,title),
      more ? h("a",{class:"more",href:"#books?sort="+sort},"더보기 ", h("span",{"aria-hidden":"true"},"›")) : null),
    list.length ? h("div",{class:"sr-list"}, list.slice(0,max).map(b=>h("a",{class:"sr-card",href:"#book/"+encodeURIComponent(b.id)},
      coverEl(b,{fav:true}), h("div",{class:"t"}, b.title))))
      : h("p",{class:"small muted"}, empty));
  const nNew = p ? DY.newBooks().length : 0;
  show(hero,
    nNew ? h("a",{class:"me-new",href:"#log/books"}, h("span",null,`📚 읽었던 책 ${nNew}권이 책자람에 새로 들어왔어요! 이제 퀴즈를 풀 수 있어요`), h("b",null,"보러 가기 ›")) : null,
    h("div",{class:"rows"},
      shelfRow(null, "인기 도서", "popular", sortBooks(books,"popular"), "아직 책이 없어요."),
      shelfRow(null, "신규 도서", "new", sortBooks(books,"new"), "아직 책이 없어요."),
      readBookIds().size >= PICK_MIN ? shelfRow(null, "추천 도서", "pick", sortBooks(books,"pick"), "추천할 책이 없어요.", 5, false) : null,
      h("section",{class:"shelf-row guide-row"},
        h("div",{class:"sr-h"}, h("h2",null,"부모 가이드")),
        h("div",{class:"gd-list"}, PARENT_GUIDES.map(([slug,t,sub])=>h("a",{class:"gd-card",href:`/guide/${slug}/`}, h("b",null,t), h("span",null,sub)))))));
}
// 홈 '부모 가이드' (글은 tools/guides.py → guide/<slug>/ 정적 페이지)
const PARENT_GUIDES = [
  ["grade1-reading","초1 책읽기 가이드","읽어 주기에서 혼자 읽기로"],
  ["grade2-reading","초2 책읽기 가이드","혼자 읽는 힘 키우기"],
  ["read-aloud","책 읽어 주기","저학년도 계속 읽어 줘요"],
  ["reluctant-reader","책을 싫어하는 아이","좋아하는 것에서 시작해요"],
  ["reading-habit","독서 습관 기르기","매일 같은 시간, 짧게"],
  ["reading-log","독서 기록 남기기","독후감보다 가볍게"]];
// 인기: 많이 푼 순, 같으면 나중에 올린 책 먼저 (푼 횟수는 지금은 이 기기 기록 — 전체 이용 통계는 서버가 생기면 바꾼다)
// 최신: 나중에 올린 순 · 제목: 가나다 → ABC · 추천: 읽던 책과 글 양이 비슷하고 아직 안 푼 책을 날마다 섞어서
const newer = (a,b) => (b.createdAt||b.updatedAt||0)-(a.createdAt||a.updatedAt||0);
const isHangul = t => /^[\s\p{P}]*[\u3131-\u318E\uAC00-\uD7A3]/u.test(t||"");
const byTitle = (a,b) => (isHangul(b.title)-isHangul(a.title)) || String(a.title).localeCompare(String(b.title), isHangul(a.title)?"ko":"en", {sensitivity:"base", numeric:true});
// 추천 도서는 책을 5권 이상 풀어야 보인다
const PICK_MIN = 5;
const norm = s => String(s||"").replace(/\s+/g,"").toLowerCase();
// "최은옥 글, 김무연 그림" → ["최은옥","김무연"] (글·그림·옮김 같은 말은 뺀다)
const ROLE = "원작|글|그림|지음|옮김|엮음|역음|번역|만화|글·그림|글과 그림|저|역|편";
const authorNames = b => String(b.author||"").split(/[,/&]/).map(x=>norm(x.replace(/\(.*?\)/g,"").replace(new RegExp(`^\\s*(${ROLE})\\s+`),"").replace(new RegExp(`\\s+(${ROLE})\\s*$`),""))).filter(x=>x.length>1 && !new RegExp(`^(${ROLE})$`).test(x));
function sortBooks(books, sort){
  const list = books.slice();
  if (sort==="popular"){
    const plays = {}; playLog().forEach(x=>plays[x.bookId]=(plays[x.bookId]||0)+1);
    return list.sort((a,b)=>(plays[b.id]||0)-(plays[a.id]||0) || newer(a,b));
  }
  if (sort==="title") return list.sort(byTitle);
  if (sort==="new") return list.sort(newer);
  if (sort==="pick"){
    const read = readBookIds();
    if (read.size < PICK_MIN) return [];
    // 푼 책들의 언어·출판사·작가를 세고 글자 수준(tl)이 가까운지 보아, 많이 겹치는 안 푼 책부터 (같은 점수는 날마다 섞어서)
    const done = books.filter(b=>read.has(b.id));
    const tally = key => { const m={}; done.forEach(b=>key(b).forEach(k=>m[k]=(m[k]||0)+1)); return m; };
    const tlT = avgTl(done), pub = tally(b=>b.publisher?[norm(b.publisher)]:[]), au = tally(authorNames);
    const lg = tally(b=>b.lang?[b.lang]:[]);
    const n = done.length;
    const score = b => 2*(lg[b.lang]||0)/n + 3*tlFit(b, tlT) + 2*Math.min(1,(pub[norm(b.publisher)]||0)/2) + 3*Math.min(1,Math.max(0,...authorNames(b).map(a=>au[a]||0))/2);
    const day = Math.floor(Date.now()/864e5);
    const seed = id => { let x=day; for (const c of id) x=(x*31+c.charCodeAt(0))%100003; return x; };
    const sc = {}; list.forEach(b=>sc[b.id]=score(b));
    return list.filter(b=>!read.has(b.id)).sort((a,b)=>(sc[b.id]-sc[a.id]) || seed(a.id)-seed(b.id));
  }
  return list;
}
window.addEventListener("hashchange", ()=>{
  // 푸는 중에 뒤로 가기 등으로 주소가 바뀌면 풀던 주소로 되돌려 놓고 먼저 물어본다
  if (playing() && location.hash!==S.play.hash){
    history.pushState(null, "", S.play.hash || location.pathname);
    if (!leaveDlg) askLeave().then(ok=>{ if (ok) history.back(); });
    return;
  }
  route();
});
// 다른 앱에 다녀오면 책 목록을 다시 확인하고, 홈·도서목록·내 책장을 보고 있으면 바로 다시 그린다
document.addEventListener("visibilitychange", async ()=>{
  if (document.visibilityState !== "visible" || Date.now() - (S.booksAt||0) < BOOKS_TTL) return;
  const changed = await loadBooks();
  if (changed && ["home","books","shelf"].includes(S.nav) && !document.querySelector("dialog[open]")) route();
});
// 푸는 중에 사이트 안 링크(로고·메뉴·포인트·표지·아래쪽 약관 등)를 누르면 나갈지 먼저 물어본다
document.addEventListener("click", e=>{
  if (!playing() || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest && e.target.closest("a[href]");
  if (!a || a.target==="_blank" || !/^https?:$/.test(a.protocol)) return;
  e.preventDefault(); e.stopPropagation();
  const href = a.getAttribute("href");
  askLeave().then(ok=>{ if (!ok) return; if (href===location.hash) route(); else location.href = a.href; });
}, true);
// 주소가 지금과 같으면 hashchange가 일어나지 않으므로 직접 다시 연다 (예: 같은 설정으로 다시 풀기)
document.addEventListener("click", e=>{
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (a && a.getAttribute("href")===location.hash){ e.preventDefault(); route(); }
});

/* ---------- 도서목록 ---------- */
const SORTS = {popular:"인기순", new:"최신순", title:"제목순"};
const LANG_OPTS = {all:"전체 언어", ...LANGS};
const LEVEL_OPTS = {all:"전체 단계", ...Object.fromEntries(Object.entries(LEVELS).map(([k,v])=>[k, `${v} · ${LEVEL_PAGES[k]}`]))};
function listView(){ return homeView(); }
const flatText = s => String(s||"").toLowerCase().replace(/[\s·.,:'’!?~-]+/g,"");
function filteredBooks(){
  const f = S.filter;
  let list = S.books.filter(b=>(f.lang==="all"||b.lang===f.lang)
    &&(f.level==="all"||String(levelOf(b))===f.level)&&(!f.curr||currOf(b).length));
  list = sortBooks(list, f.sort in SORTS || f.sort==="pick" ? f.sort : "popular");
  const q = flatText(f.q);
  if (q) list = list.filter(b=>[b.title,b.author,b.publisher].some(x=>flatText(x).includes(q)));
  return list;
}
// 도서목록은 처음에 약 BOOK_PAGE권만 그리고, 아래로 내려 끝에 가까워지면 다음 묶음을 붙인다 (책이 많아져도 처음 화면이 빠르게)
// 한 묶음은 한 줄 칸 수의 배수로 맞춘다: 6칸이면 96권, 5칸이면 100권, 4칸이면 100권 (마지막 줄이 비지 않게)
const BOOK_PAGE = 100;
function gridCols(grid){
  const n = grid.isConnected ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
  if (n) return n;
  const w = innerWidth;   // 아직 화면에 붙기 전에는 style.css 기준으로 어림
  return w >= 1024 ? 6 : w >= 768 ? 4 : Math.max(1, Math.floor((w - 16) / 132));
}
const pageSize = grid => { const c = gridCols(grid); return Math.max(c, Math.floor(BOOK_PAGE / c) * c); };
function bookGrid(){
  const list = filteredBooks();
  if (S.loadErr) return h("p",{class:"empty"},S.loadErr);
  if (!list.length){
    const msg = S.books.length ? "조건에 맞는 책이 없어요. 검색어나 단계를 바꿔 보세요." : "아직 준비된 책이 없어요.";
    const q = S.filter.q.trim();
    if (!q || !S.books.length) return h("p",{class:"empty"}, msg);
    return h("div",{class:"empty"}, h("p",null,msg), h("p",null,"찾는 책이 없으면 신청해 주세요."),
      h("button",{type:"button",class:"btn primary",onclick:()=>openBookRequest(q)},"도서 신청하기"));
  }
  const grid = h("div",{class:"bl-grid"});
  const sentinel = h("div",{class:"bl-more","aria-hidden":"true"});
  let shown = 0, io = null;
  const card = b => h("a",{class:"bl-card",href:"#book/"+encodeURIComponent(b.id)},
    coverEl(b,{fav:true}), h("div",{class:"t"},b.title), h("div",{class:"a"},b.author));
  // 보이는 책을 upto권으로 맞춘다 (모자라면 붙이고, 넘치면 뒤에서 뺀다)
  const showTo = upto => {
    upto = Math.min(upto, list.length);
    if (upto > shown) grid.append(...list.slice(shown, upto).map(card));
    else while (grid.children.length > upto) grid.lastElementChild.remove();
    shown = upto;
    if (shown >= list.length){ if (io) io.disconnect(); sentinel.remove(); }
  };
  const more = () => showTo(shown + pageSize(grid));
  more();
  if (shown < list.length){
    if ("IntersectionObserver" in window){
      io = new IntersectionObserver(es=>{ if (!sentinel.isConnected) return io.disconnect(); if (es.some(e=>e.isIntersecting)) more(); }, {rootMargin:"600px 0px"});
      // 화면에 붙은 뒤 실제 칸 수로 첫 묶음을 다시 맞추고 나서 스크롤을 지켜본다
      setTimeout(()=>{ if (!grid.isConnected) return; showTo(pageSize(grid)); if (sentinel.isConnected) io.observe(sentinel); });
    } else { while (shown < list.length) more(); }
  }
  return h("div",null, grid, sentinel);
}
// 펼침 메뉴 (전체 언어 ⌄)
function dropdown(key, opts){
  const f = S.filter;
  const wrap = h("div",{class:"dd"});
  const btn = h("button",{type:"button",class:"dd-btn","aria-haspopup":"listbox","aria-expanded":"false"},
    h("span",null, opts[f[key]]||opts.all), h("span",{class:"chev","aria-hidden":"true"}));
  const menu = h("ul",{class:"dd-menu",role:"listbox",hidden:true}, Object.entries(opts).map(([v,l])=>
    h("li",null, h("button",{type:"button",role:"option","aria-selected":String(f[key]===v), onclick:()=>{ f[key]=v; homeView(); }}, l))));
  const setOpen = on => { menu.hidden = !on; btn.setAttribute("aria-expanded", String(on)); wrap.classList.toggle("open", on); };
  btn.onclick = e => { e.stopPropagation(); const on = menu.hidden; document.querySelectorAll(".dd.open").forEach(d=>d.__close && d.__close()); setOpen(on); };
  wrap.__close = () => setOpen(false);
  wrap.append(btn, menu);
  return wrap;
}
document.addEventListener("click", e=>{ if (!e.target.closest(".dd")) document.querySelectorAll(".dd.open").forEach(d=>d.__close && d.__close()); });
document.addEventListener("keydown", e=>{ if (e.key==="Escape") document.querySelectorAll(".dd.open").forEach(d=>d.__close && d.__close()); });
function homeView(){
  const f = S.filter;
  // 검색창은 홈 화면 검색창과 같은 모양. 글자를 칠 때마다 바로 걸러 준다
  const input = h("input",{name:"q",type:"search",placeholder:"책 제목이나 지은이로 찾기","aria-label":"책 검색",value:f.q,
    oninput:e=>{ f.q=e.target.value; grid.replaceWith(grid=bookGrid()); }});
  const search = h("form",{class:"hero-search bl-search",role:"search",onsubmit:e=>{ e.preventDefault(); f.q=input.value; grid.replaceWith(grid=bookGrid()); input.blur(); }},
    h("span",{class:"i","aria-hidden":"true"}, ICONS.search), input,
    h("button",{type:"submit",class:"go-btn","aria-label":"검색"}, ICONS.search));
  // 정렬 버튼 바로 옆에 언어 펼침 메뉴
  const sorts = h("div",{class:"bl-sorts"},
    h("div",{class:"bl-pills",role:"group","aria-label":"정렬"}, Object.entries(SORTS).map(([v,l])=>
      h("button",{type:"button",class:"sort-pill","aria-pressed":String(f.sort===v), onclick:()=>{ f.sort=v; homeView(); }}, l))),
    h("div",{class:"bl-dds"},
      dropdown("level", LEVEL_OPTS), dropdown("lang", LANG_OPTS),
      S.books.some(b=>currOf(b).length) ? h("button",{type:"button",class:"sort-pill","aria-pressed":String(!!f.curr),onclick:()=>{ f.curr=!f.curr; homeView(); }},"교과서 수록·연계") : null));
  let grid = bookGrid();
  show(h("section",{class:"booklist"}, search, h("div",{class:"bl-bar"}, sorts), grid));
}

/* ---------- 내 책장: 문제를 푼 책 ---------- */
function needLogin(title){
  if (A.user && !profile()) return [h("section",{class:"hello"}, h("h1",null,title)),
    h("div",{class:"empty"}, h("p",null,"누가 읽을지 사용자를 먼저 골라 주세요."), h("button",{class:"btn primary",type:"button",onclick:afterLogin},"사용자 고르기"))];
  return [h("section",{class:"hello"}, h("h1",null,title)),
    h("div",{class:"empty"}, h("p",null,"로그인하면 읽은 책과 기록을 모아 볼 수 있어요."),
      h("div",{class:"row",style:"justify-content:center"},
        h("button",{class:"btn",type:"button",onclick:()=>openAuth("join")},"가입하기"),
        h("button",{class:"btn primary",type:"button",onclick:()=>openAuth("login")},"로그인")))];
}
// 문제를 끝까지 푼 책을 마지막으로 푼 순서대로 (예전 기록만 있는 책은 뒤에)
function readBooksByRecent(){
  const last = {}; playLog().forEach(x=>{ if (x && x.bookId) last[x.bookId] = Math.max(last[x.bookId]||0, x.at||0); });
  const read = readBookIds();
  return S.books.filter(b=>read.has(b.id)).sort((a,b)=>(last[b.id]||0)-(last[a.id]||0));
}
S.shelfOpen = {next:false, fav:false, read:false};
// 다음에 읽을 책: 아직 안 읽은 책 중에서, 최근에 읽은 책들의 단계·글자 수준에 가깝거나 한 단계 위인 책부터
//  (교과 연계 책을 조금 앞에, 같은 점수는 날마다 섞어서). 아직 읽은 책이 없으면 1단계부터.
function nextBooks(){
  const byId = Object.fromEntries(S.books.map(b=>[b.id,b]));
  const own = new Set([...readBookIds(), ...DY.diaryBookIds()]);
  const recent = [...readBooksByRecent(), ...DY.diaryBookIds().slice().reverse().map(id=>byId[id])].filter(Boolean).slice(0, 6);
  const lvs = recent.map(levelOf).filter(Boolean);
  const target = lvs.length ? Math.round(lvs.reduce((s,v)=>s+v,0)/lvs.length) : 1;
  const tlT = avgTl(recent);
  const langs = new Set(recent.map(b=>b.lang)); if (!langs.size) langs.add("ko");
  const day = Math.floor(Date.now()/864e5);
  const seed = id => { let x=day; for (const c of id) x=(x*31+c.charCodeAt(0))%100003; return x; };
  const score = b => { const l = levelOf(b) || target, d = l - target;
    return (d===0 ? 0 : d===1 ? 0.5 : Math.abs(d)+0.5) + (1 - tlFit(b, tlT)) - (currOf(b).length ? 0.3 : 0); };
  return S.books.filter(b=>!own.has(b.id) && langs.has(b.lang)).sort((a,b)=>score(a)-score(b) || seed(a.id)-seed(b.id)).slice(0, 12);
}
// 접혀 있을 땐 화면 너비에 맞춰 '한 줄'에 들어가는 만큼만 보여 준다 (칸 수는 CSS 격자가 정함, 창 크기가 바뀌면 다시 셈)
function shelfSection(key, icon, title, list, empty){
  const open = S.shelfOpen[key];
  const toggle = h("button",{type:"button",class:"sh-toggle",hidden:true,"aria-expanded":String(open),"aria-label":open?`${title} 접기`:`${title} 모두 보기`,
    onclick:()=>{ S.shelfOpen[key] = !open; shelfView(); }}, h("span",{class:"chev","aria-hidden":"true"}));
  const grid = list.length ? h("div",{class:"bl-grid"}, list.map(b=>h("a",{class:"bl-card",href:"#book/"+encodeURIComponent(b.id)},
      coverEl(b,{fav:true}), h("div",{class:"t"},b.title), h("div",{class:"a"},b.author)))) : null;
  if (grid){
    const fit = () => {
      if (!grid.isConnected) return;
      const cols = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length);
      [...grid.children].forEach((c,i)=>{ c.hidden = !open && i >= cols; });
      toggle.hidden = list.length <= cols;
    };
    queueMicrotask(fit); requestAnimationFrame(fit);
    if ("ResizeObserver" in window){
      const ro = new ResizeObserver(()=>{ if (!grid.isConnected) return ro.disconnect(); fit(); });
      ro.observe(grid);
    }
  }
  return h("section",{class:"shelf-sec"+(open?" open":"")},
    h("div",{class:"sr-h"}, safeImg(`img/icon-${icon}.png`, {class:"sr-i","aria-hidden":"true"}),
      h("h2",null, title, h("span",{class:"sh-n"}, String(list.length))), toggle),
    grid || h("div",{class:"sh-empty"}, empty));
}
function shelfView(){
  if (!profile()) return show(h("section",{class:"booklist"}, ...needLogin("내 책장")));
  const byId = Object.fromEntries(S.books.map(b=>[b.id,b]));
  const favs = favList().map(x=>byId[x.id]).filter(Boolean);
  show(h("section",{class:"booklist shelf"},
    shelfSection("next","pick","다음에 읽을 책", nextBooks(), [h("p",null,"새로 읽을 책을 모두 읽었어요! 도서목록에서 더 찾아보세요."), h("a",{class:"btn primary",href:"#books"},"책 둘러보기")]),
    shelfSection("fav","fav","즐겨찾기", favs, [h("p",null,"책 표지 오른쪽 위의 ⊕ 버튼을 누르면 여기에 모여요."), h("a",{class:"btn primary",href:"#books"},"책 둘러보기")]),
    shelfSection("read","read","읽은 책", readBooksByRecent(), [h("p",null,"문제를 끝까지 푼 책이 여기에 모여요."), h("a",{class:"btn primary",href:"#books"},"책 고르러 가기")])));
}
/* ---------- 책 화면: 챕터와 문제 수 고르기 ---------- */
const COUNT_STEPS = [5, 10, 15, 20];
const partKey = (b, chs) => chs.length===b.chapters.length ? "all" : chs.slice().sort((x,y)=>x-y).join(",");
const partChapters = PT.partChapters;
// 같은 책·같은 챕터 조합에서 가장 좋은 기록 (문제 수가 달라도 맞힌 비율이 가장 높은 것)
// 그 범위를 가장 최근에 끝까지 푼 결과 (틀린 문제 다시 풀기는 제외)
function bestOf(bookId, part){
  const r = playLog().filter(x=>x.bookId===bookId && x.part===part).pop();
  return r && r.total ? r : null;
}
const COUNT_OPTS = [5, 10, 20];
// 아이콘 그림 (GPT로 만든 그림이 img/ 에 있으면 쓰고, 없으면 글자만)
function safeImg(src, attrs){ const im = h("img", {alt:"", ...attrs}); im.addEventListener("error", ()=>im.remove()); im.src = src; return im; }
const iconImg = (name, cls) => safeImg(`img/ic-${name}.png`, {class:"ico "+(cls||""), "aria-hidden":"true"});
// 장 이름: 책에 인쇄된 번호를 그대로 쓰고, 번호 없는 앞·뒤 부분(프롤로그·차례·에필로그 등)과 0장은 숫자 대신 이름으로 보인다.
// 도서DB가 장마다 label을 실어 보내면 그것을 쓰고, 없으면 장 제목으로 짐작한다.
const CH_HEAD = /프롤로그|들어가(?:며|는\s*(?:글|말))|머리말|여는\s*글|차례|목차|prologue/i;
const CH_TAIL = /에필로그|나오며|맺음말|닫는\s*글|작가의\s*말|글쓴이의\s*말|epilogue/i;
const chLabelCache = new WeakMap();
function chLabels(b){
  if (chLabelCache.has(b)) return chLabelCache.get(b);
  const chs = (b.chapters||[]).slice().sort((x,y)=>x.no-y.no), m = {};
  let lead = 0; while (lead<chs.length && (chs[lead].no===0 || CH_HEAD.test(chs[lead].title||""))) lead++;
  let tail = chs.length; while (tail>lead && CH_TAIL.test(chs[tail-1].title||"")) tail--;
  const off = chs.slice(0, lead).filter(c=>c.no>0).length;
  chs.forEach((c,i)=>{
    if (c.label!=null && String(c.label).trim()) m[c.no] = String(c.label).trim();
    else if (i<lead || i>=tail){ const k = String(c.title||"").match(i<lead?CH_HEAD:CH_TAIL); m[c.no] = k ? k[0].replace(/\s+/g," ") : "시작"; }
    else m[c.no] = String(c.no - off);
  });
  chLabelCache.set(b, m); return m;
}
const chLabel = (b, no) => chLabels(b)[no] ?? String(no);
const chName = (b, no) => { const l = chLabel(b, no); return /^\d+$/.test(l) ? l+"장" : l; };
// 화면에는 책 목차 제목을 그대로 보인다(번호가 인쇄된 책은 제목에 번호가 들어 있다). 제목이 없을 때만 장 이름을 쓴다.
const chText = (b, no) => String((b.chapters.find(c=>c.no===no)||{}).title||"").trim() || chName(b, no);
const rangeText = (b, nos) => nos.length===1 ? chText(b, nos[0]) : `목차 ${nos.length}개`;
function selSummary(b, sel){
  const chs = b.chapters.filter(c=>sel.chs.has(c.no));
  const pool = b.questions.filter(q=>sel.chs.has(q.chapter)).length;
  const n = Math.min(sel.want, pool);
  const range = chs.length===b.chapters.length ? "전체" : rangeText(b, chs.map(c=>c.no));
  return {chs:chs.map(c=>c.no), pool, n, range};
}
async function bookView(id){
  show(h("p",{class:"loading"},"불러오는 중…"));
  let b; try{ b = await loadBook(id); }catch{ return show(h("p",{class:"empty"},"이 책을 찾을 수 없어요."), h("p",{class:"empty"},h("a",{href:"#books"},"도서목록으로"))); }
  if (!S.sel || S.sel.bookId!==b.id) S.sel = {bookId:b.id, chs:new Set(b.chapters.map(c=>c.no)), want:10};
  renderBook(b);
}
/* ---------- 01 도서 상세 ---------- */
function renderBook(b){
  const sel = S.sel, sm = selSummary(b, sel);
  const part = sm.chs.length ? partKey(b, sm.chs) : "all";
  const best = bestOf(b.id, part);
  show(
    h("nav",{class:"crumb","aria-label":"위치"}, h("a",{href:"#"},"홈"), h("span",{"aria-hidden":"true"},"›"), h("a",{href:"#books"},"도서목록"), h("span",{"aria-hidden":"true"},"›"), h("span",null,"도서 상세")),
    h("section",{class:"bd"},
      coverEl(b,{fav:true}),
      h("div",{class:"bd-info"},
        h("div",{class:"bd-title"}, h("h1",null,b.title)),
        h("dl",{class:"bd-meta"},
          h("dt",null, iconImg("author"), "지은이"), h("dd",null, b.author||"—"),
          h("dt",null, iconImg("publisher"), "출판사"), h("dd",null, b.publisher||"—"),
          levelOf(b) ? [h("dt",null, iconImg("level"), "읽기 단계"), h("dd",null, `${LEVELS[levelOf(b)]}${bookPages(b) ? ` · ${bookPages(b)}쪽` : ""}`)] : null,
          currOf(b).length ? [h("dt",null, iconImg("intro"), "교과 연계"), h("dd",null, currOf(b).join(", "))] : null),
        h("div",{class:"bd-play"},
          h("a",{class:"btn primary big",href:`#play/${encodeURIComponent(b.id)}/${encodeURIComponent(part)}/${sm.n}`}, "▶ 문제 풀기"),
          h("div",{class:"bd-set"},
            h("button",{type:"button",class:"set-row","aria-label":`문제수 ${sm.n}문제, 눌러서 바꾸기`,onclick:()=>openSettings(b,"count")},
              h("span",{class:"k"},"문제수:"), h("span",{class:"v"}, `${sm.n}문제`)),
            h("button",{type:"button",class:"set-row","aria-label":`출제범위 ${sm.range}, 눌러서 바꾸기`,onclick:()=>openSettings(b,"range")},
              h("span",{class:"k"},"출제범위:"), h("span",{class:"v"}, sm.range)),
            best ? h("p",{class:"set-best"}, `최근 ${best.score}/${best.total}`) : null),
          profile() ? h("button",{type:"button",class:"btn sm bd-log",onclick:()=>DY.openBookForm(null, b)}, "📖 읽은 책으로 기록하기") : null))));
}
/* ---------- 02 문제 설정 ---------- */
// mode: "range" = 출제범위만, "count" = 문제수만
function openSettings(b, mode){
  const draft = {chs:new Set(S.sel.chs), want:S.sel.want};
  const dlg = h("dialog",{class:"settings"});
  const close = () => { dlg.close(); dlg.remove(); };
  const draw = () => {
    const allOn = draft.chs.size===b.chapters.length;
    const pool = b.questions.filter(q=>draft.chs.has(q.chapter)).length;
    const opts = [...COUNT_OPTS.filter(n=>n<pool), pool].filter((n,i,a)=>n>0 && a.indexOf(n)===i);
    const cur = Math.min(draft.want, pool);
    dlg.replaceChildren(h("form",{method:"dialog",class:"set-in",onsubmit:e=>{ e.preventDefault(); if (!draft.chs.size) return;
        S.sel = {bookId:b.id, chs:draft.chs, want:draft.want}; close(); renderBook(b); }},
      h("div",{class:"set-h"}, h("h2",null, iconImg(mode==="count"?"count":"range"), mode==="count" ? "문제수" : "출제범위", mode==="count" ? null : h("small",null," (목차 선택 · 여러 개 가능)")),
        h("button",{type:"button",class:"x",onclick:close,"aria-label":"닫기"},"✕")),
      mode==="count" ? (pool ? h("div",{class:"pills"}, opts.map(n=>h("button",{type:"button",class:"pill","aria-pressed":String(cur===n || (n===pool && draft.want>=pool)),
        onclick:()=>{ draft.want = n===pool ? Infinity : n; draw(); }}, n===pool && !COUNT_OPTS.includes(n) ? `모두 ${n}문제` : `${n}문제`)))
        : h("p",{class:"small muted"},"출제범위를 먼저 골라 주세요.")) : null,
      mode==="count" ? null : h("div",{class:"range"},
        h("button",{type:"button",class:"pill all-pill","aria-pressed":String(allOn),onclick:()=>{ draft.chs = allOn ? new Set() : new Set(b.chapters.map(c=>c.no)); draw(); }},`전체 (${b.count}문제)`),
        h("div",{class:"ch-pills"}, b.chapters.map(c=>h("button",{type:"button",class:"pill ch-pill","aria-pressed":String(!allOn && draft.chs.has(c.no)),
          onclick:()=>{ if (allOn) draft.chs = new Set([c.no]); else if (draft.chs.has(c.no)) draft.chs.delete(c.no); else draft.chs.add(c.no); draw(); }},
          h("span",null, chText(b, c.no)), h("small",null,`${c.count}문제`))))),
      h("p",{class:"small muted set-sum"}, draft.chs.size ? `${allOn?"전체":rangeText(b, [...draft.chs].sort((x,y)=>x-y))}에서 ${Math.min(draft.want,pool)}문제를 내요` : "목차를 하나 이상 골라 주세요"),
      h("div",{class:"set-btns"},
        h("button",{type:"button",class:"btn",onclick:close},"취소"),
        h("button",{type:"submit",class:"btn primary",disabled:!draft.chs.size},"적용하기"))));
  };
  draw();
  document.body.append(dlg); dlg.showModal();
  dlg.addEventListener("click", e=>{ if (e.target===dlg) close(); });
  dlg.addEventListener("close", ()=>dlg.remove());
}
/* ---------- 문제 고르기 ---------- */
// 고른 챕터마다 쪽수 비율대로 문제 수를 나눠 고르게 낸다 (예: 5챕터가 10%·30%·20%·20%·20%이고 10문제면 1·3·2·2·2).
//  챕터가 하나뿐이면 그 챕터를 앞·중간·뒷부분 셋으로 나눠 같은 방식으로 낸다.
//  어려운 문제(d=3)는 전체의 4분의 1쯤 되게 같은 챕터 안에서 바꿔 맞추고, 이야기 순서대로 낸다.
// shareOut · questionGroups 는 points.js 에 있다 (예전 기록 포인트 소급 계산도 같은 방식을 써야 해서)
const { shareOut, questionGroups } = PT;
function drawQuestions(b, pool, n){
  if (n >= pool.length) return pool.slice();
  const groups = questionGroups(b, pool);
  const quota = shareOut(n, groups);
  const picks = groups.map((g,i)=>{ const s = shuffle(g.list.slice()); return {take:s.slice(0,quota[i]), rest:s.slice(quota[i])}; });
  // 상(d=3)을 전체 4분의 1쯤으로: 같은 묶음 안에서만 바꿔서 챕터 비율은 그대로 둔다
  const want = Math.round(n/4);
  let hard = picks.reduce((s,x)=>s+x.take.filter(q=>q.d===3).length,0);
  for (const x of shuffle(picks.slice())){
    while (hard < want){ const i = x.take.findIndex(q=>q.d!==3), j = x.rest.findIndex(q=>q.d===3); if (i<0||j<0) break; [x.take[i], x.rest[j]] = [x.rest[j], x.take[i]]; hard++; }
    while (hard > want){ const i = x.take.findIndex(q=>q.d===3), j = x.rest.findIndex(q=>q.d!==3); if (i<0||j<0) break; [x.take[i], x.rest[j]] = [x.rest[j], x.take[i]]; hard--; }
  }
  const picked = new Set(picks.flatMap(x=>x.take));
  return pool.filter(q=>picked.has(q));
}

/* ---------- 문제 풀기 ---------- */
// 푸는 중 = 문제를 내고 아직 '결과 보기'를 누르지 않은 동안
const playing = () => !!(S.play && !S.play.done);
// 푸는 중이면 나갈지 물어본다. 나가도 되면(또는 푸는 중이 아니면) true
let leaveDlg = null;
function askLeave(){
  if (!playing()) return Promise.resolve(true);
  if (leaveDlg) return Promise.resolve(false);
  return new Promise(res=>{
    // 브라우저의 close 알림은 늦게 올 수 있어서 누른 즉시 정리한다
    const end = ok => { if (leaveDlg!==dlg) return; leaveDlg = null; dlg.close(); dlg.remove(); if (ok){ S.play = null; dropPlay(); } res(ok); };
    const dlg = leaveDlg = h("dialog",{class:"login acc leave","aria-labelledby":"leaveT"},
      h("div",{class:"login-in"},
        h("h2",{id:"leaveT"},"문제 풀기를 그만할까요?"),
        h("p",{class:"muted"},"지금 나가면 지금까지 고른 답이 모두 사라져요."),
        h("div",{class:"set-btns"},
          h("button",{type:"button",class:"btn",onclick:()=>end(true)},"나가기"),
          h("button",{type:"button",class:"btn primary",autofocus:true,onclick:()=>end(false)},"계속 풀기"))));
    dlg.addEventListener("click", e=>{ if (e.target===dlg) end(false); });
    dlg.addEventListener("close", ()=>end(false));
    document.body.append(dlg); dlg.showModal();
  });
}
// 새로고침은 우리 팝업으로 막을 수 없어서, 풀던 문제와 고른 답을 이 탭에 적어 두었다가 다시 열리면 되살리고 물어본다
const PLAY_KEEP = "playing";
function keepPlay(){
  const p = S.play;
  try{ sessionStorage.setItem(PLAY_KEEP, JSON.stringify({hash:p.hash, id:p.book.id, part:p.part, n:p.n, label:p.label, retry:p.retry, i:p.i, answers:p.answers, sel:[...S.sel.chs], want:S.sel.want, list:p.list.map(q=>[q.id, q.order])})); }catch{}
}
function dropPlay(){ try{ sessionStorage.removeItem(PLAY_KEEP); }catch{} }
let resuming = null;
function resumePlay(){ return resuming || (resuming = restorePlay().finally(()=>{ resuming = null; })); }
async function restorePlay(){
  let k = null; try{ k = JSON.parse(sessionStorage.getItem(PLAY_KEEP)); }catch{}
  if (!k) return false;
  const b = k.hash===location.hash ? await loadBook(k.id).catch(()=>null) : null;
  const list = b && k.list.map(([id, order])=>{ const q = b.questions.find(x=>x.id===id); return q && {...q, order}; });
  // 다른 화면으로 옮겼거나 그사이 문제가 없어졌으면 되살리지 않는다
  if (!list || !list.length || list.some(q=>!q) || k.hash!==location.hash){ dropPlay(); return false; }
  S.sel = {bookId:b.id, chs:new Set(k.sel), want:k.want};
  S.play = {hash:k.hash, done:false, book:b, part:k.part, n:k.n, label:k.label, retry:k.retry, list, i:k.i, answers:k.answers, right:0, wrong:[]};
  playView();
  askLeave().then(ok=>{ if (!ok) return; if (location.hash.startsWith("#play/")) location.replace(`#book/${encodeURIComponent(b.id)}`); else route(); });
  return true;
}
async function startPlay(id, part, n, onlyIds){
  const at = location.hash;
  let b; try{ b = await loadBook(id); }catch{ return show(h("p",{class:"empty"},"이 책을 찾을 수 없어요.")); }
  if (location.hash!==at) return; // 책을 불러오는 사이 다른 화면으로 갔으면 그만둔다
  const chs = partChapters(b, part);
  const pool = b.questions.filter(q=>chs.includes(q.chapter));
  if (!pool.length) return bookView(id);
  const count = Math.max(1, Math.min(n || pool.length, pool.length));
  const qs = onlyIds ? pool.filter(q=>onlyIds.includes(q.id)) : drawQuestions(b, pool, count);
  if (!qs.length) return bookView(id);
  const key = partKey(b, chs);
  const label = key==="all" ? "전체" : chs.length===1 ? chText(b, chs[0]) : `목차 ${chs.length}개`;
  S.sel = {bookId:b.id, chs:new Set(chs), want:(S.sel&&S.sel.bookId===b.id&&S.sel.want)||count};
  S.play = {
    hash:at, done:false, book:b, part:key, n:count, label, retry: !!onlyIds,
    list: qs.map(q=>({...q, order:shuffle([0,1,2,3])})),
    i:0, answers:qs.map(()=>null), right:0, wrong:[],
  };
  playView();
}
function playView(){
  keepPlay();
  const p = S.play, q = p.list[p.i], total = p.list.length;
  const mine = p.answers[p.i];
  const done = p.answers.filter(x=>x!=null).length;
  const opts = h("div",{class:"opts2",role:"radiogroup","aria-label":"보기"}, q.order.map((ci,k)=>
    h("button",{class:"opt2",type:"button",role:"radio","aria-checked":String(mine===ci),onclick:()=>pick(ci)},
      h("span",{class:"t"}, q.choices[ci]), mine===ci ? h("span",{class:"ck","aria-hidden":"true"},"✓") : null)));
  const last = p.i+1===total;
  show(h("div",{class:"play2"},
    h("div",{class:"p2-top"},
      h("a",{href:`#book/${encodeURIComponent(p.book.id)}`,class:"p2-cover","aria-label":"그만 풀고 책으로"}, coverEl(p.book)),
      h("div",{class:"p2-t"}, h("b",null,p.book.title), h("small",null, `${p.label}${p.retry?" · 틀린 문제":""}`)),
      h("div",{class:"p2-prog"}, h("span",{class:"count"}, h("b",null,p.i+1), ` / ${total}`),
        h("div",{class:"bar","aria-hidden":"true"}, h("i",{style:`width:${Math.round(done/total*100)}%`})))),
    h("div",{class:"qcard2"},
      h("p",{class:"q"}, iconImg("question","qmark"), h("span",null,q.question)),
      opts),
    h("div",{class:"p2-nav"},
      h("button",{class:"btn big ghost",type:"button",disabled:p.i===0,onclick:()=>move(-1)},"‹ 이전 문제"),
      h("button",{class:"btn big primary",type:"button",id:"nextBtn",disabled:mine==null,onclick:()=>move(1)}, last ? "결과 보기" : "다음 문제 ›"))));
}
function pick(ci){ const p = S.play; p.answers[p.i] = ci; playView(); }
function move(d){
  const p = S.play;
  if (d>0 && p.answers[p.i]==null) return;
  if (d>0 && p.i+1===p.list.length){ grade(); return resultView(); }
  p.i = Math.max(0, Math.min(p.list.length-1, p.i+d)); playView(); window.scrollTo({top:0});
}
// 채점: 끝까지 푼 뒤 한 번에
function grade(){
  const p = S.play;
  dropPlay();
  p.done = true; p.right = 0; p.wrong = [];
  p.list.forEach((q,i)=>{ if (p.answers[i]===q.answer) p.right++; else p.wrong.push(q); });
}
document.addEventListener("keydown", e=>{
  const p = S.play; if (!p || !location.hash.startsWith("#play/") || document.querySelector("dialog[open]")) return;
  if (/^[1-4]$/.test(e.key)) pick(p.list[p.i].order[Number(e.key)-1]);
  else if (e.key==="Enter" || e.key==="ArrowRight") move(1);
  else if (e.key==="ArrowLeft") move(-1);
});

// 결과 화면의 받은 포인트 칸: 챕터마다 몇 번째 시도·정답률·포인트, 꾸준함 보너스, 하루 한도
function ptBox(p){
  const r = p.pt;
  if (p.retry || !r) return h("div",{class:"pt-box none"}, h("p",null, "틀린 문제 다시 풀기는 포인트가 없어요. 새 문제로 다시 풀면 받을 수 있어요."));
  if (r.short) return h("div",{class:"pt-box none"}, h("p",null, `포인트는 한 번에 ${PT.POLICY.minQ}문제 이상 풀었을 때만 받아요. 이번에는 ${r.asked}문제를 풀었어요.`));
  const tryName = n => n===1 ? "첫 도전" : n===2 ? "두 번째 도전" : `${n}번째 도전`;
  const rows = r.lines.slice().sort((a,b)=>a.no-b.no).map(x=>h("li",null,
    h("span",{class:"pt-ch"}, chText(p.book, x.no)),
    h("span",{class:"pt-try"}, `${tryName(x.tries)} · ${x.pct}%`),
    h("b",{class:"pt-p"+(x.p?"":" zero")}, `+${x.p}P`)));
  if (r.bonus) rows.push(h("li",{class:"bonus"}, h("span",{class:"pt-ch"},"꾸준함 보너스"), h("span",{class:"pt-try"}, `${r.bonus.days}일 연속`), h("b",{class:"pt-p"}, `+${r.bonus.p}P`)));
  return h("div",{class:"pt-box"},
    h("div",{class:"pt-sum"}, h("span",null,"받은 포인트"), h("b",null, `+${r.gained}P`)),
    h("ul",{class:"pt-list"}, rows),
    r.capped ? h("p",{class:"small muted"}, `오늘은 하루에 받을 수 있는 포인트를 모두 받았어요. 내일 또 만나요!`) : null,
    !r.gained && !r.capped ? h("p",{class:"small muted"}, r.lines.some(x=>x.tries>=3) ? "세 번째 도전부터는 포인트가 없어요. 다른 챕터나 새 책에 도전해 봐요!" : "챕터 정답률이 70%를 넘으면 포인트를 받아요.") : null);
}
function resultView(){
  const p = S.play, total = p.list.length, score = p.right;
  const ratio = score/total;
  const stars = starsOf(score, total);
  // 기록 저장: 로그인한 사용자만 (틀린 문제 다시 풀기는 푼 횟수에 넣지 않고, 맞힌 문제·오답노트만 고친다)
  if (!p.saved && profile()){ p.saved = true; p.pt = saveResult(p); }
  const msg = ratio===1 ? "모두 맞혔어요! 생각이 쑥쑥 자랐어요!" : ratio>=.7 ? "아주 잘했어요! 조금만 더 하면 모두 맞힐 수 있어요." : ratio>=.4 ? "좋아요! 틀린 부분을 다시 읽고 도전해 봐요." : "책을 한 번 더 읽고 다시 도전해 볼까요?";
  const bookHref = `#book/${encodeURIComponent(p.book.id)}`;
  show(h("div",{class:"result"},
    h("div",{class:"muted small"}, `${p.book.title} · ${p.label}${p.retry?" (틀린 문제)":""}`),
    h("div",{class:"stars","aria-label":`별 ${stars}개`}, [0,1,2].map(i=>h("span",{class:i<stars?"":"off"},"★"))),
    h("div",{class:"score"}, score, h("small",null,` / ${total}`)),
    h("p",{class:"msg"}, msg),
    profile() ? ptBox(p) : h("p",{class:"small muted",style:"margin:-10px 0 18px"}, "로그인하면 점수와 틀린 문제가 독서기록에 모여요. ", h("a",{href:"#",onclick:e=>{ e.preventDefault(); openAuth("login"); }},"로그인")),
    h("div",{class:"row"},
      profile() ? h("a",{class:"btn primary room-go",href:"#room"},"내 방 꾸미러 가기") : null,
      p.wrong.length ? h("button",{class:"btn sun",type:"button",onclick:()=>startPlay(p.book.id, p.part, p.n, p.wrong.map(q=>q.id))},`틀린 문제 다시 풀기 (${p.wrong.length})`) : null,
      h("button",{class:"btn",type:"button",onclick:()=>startPlay(p.book.id, p.part, p.n)},"새 문제로 다시"),
      h("a",{class:"btn",href:bookHref},"설정 바꾸기")),
    p.wrong.length ? h("div",{class:"review"}, h("h2",null,"틀린 문제 살펴보기"),
      p.wrong.map(q=>h("div",{class:"rv"}, h("div",null,q.question), h("div",{class:"a"},`정답: ${q.choices[q.answer]}`)))) : null));
}


/* =====================================================================
   계정: 가입하기 · 로그인 · 이메일 인증 · 비밀번호 찾기/변경 · 약관 동의 · 사용자(최대 5명)
   ===================================================================== */
const { fs } = F;
const accRef = () => fs.doc(F.db, "accounts", A.user.uid);
const profCol = () => fs.collection(F.db, "accounts", A.user.uid, "profiles");
const profRef = pid => fs.doc(F.db, "accounts", A.user.uid, "profiles", pid);
const playCol = pid => fs.collection(F.db, "accounts", A.user.uid, "profiles", pid, "plays");
const pidKey = () => "pid:" + (A.user ? A.user.uid : "");
const tsMs = t => t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : 0);
const GOOGLE_G = () => { const t = document.createElement("template");
  t.innerHTML = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  return t.content.firstChild; };

// 공용 모달: 화면(screen)을 바꿔 끼우며 쓴다. lock=true 면 바깥을 눌러도 닫히지 않음 (약관 동의·첫 사용자 만들기)
let modal = null;
function openModal(lock){
  closeModal();
  const dlg = h("dialog",{class:"login acc"});
  dlg.addEventListener("cancel", e=>{ if (dlg.__lock) e.preventDefault(); });
  dlg.addEventListener("click", e=>{ if (e.target===dlg && !dlg.__lock) closeModal(); });
  dlg.__lock = !!lock;
  // 폰에서 길게 눌러 끌어도 팝업 안이 옆으로 밀리지 않게: 가로 위치는 늘 0으로 되돌린다 (위아래 스크롤만)
  dlg.addEventListener("scroll", e=>{ const t = e.target; if (t && t.scrollLeft) t.scrollLeft = 0; }, true);
  document.body.append(dlg); dlg.showModal();
  return (modal = dlg);
}
function closeModal(){ if (modal){ try{ modal.close(); }catch{} modal.remove(); modal = null; } }
const xBtn = () => h("button",{type:"button",class:"x",onclick:closeModal,"aria-label":"닫기"},"✕");
const errBox = () => h("p",{class:"err",role:"alert"});
function setErr(box, e){ box.textContent = e ? (typeof e==="string" ? e : F.errText(e)) : ""; }
async function busy(btn, fn){
  const t = btn.textContent; btn.disabled = true; btn.textContent = "잠시만요…";
  try{ return await fn(); } finally { btn.disabled = false; btn.textContent = t; }
}
const pwField = (name, ph, ac) => h("input",{class:"field",type:"password",name,placeholder:ph,autocomplete:ac||"current-password",minlength:"6",required:true});
const emailField = v => h("input",{class:"field",type:"email",name:"email",placeholder:"이메일 (아이디)",autocomplete:"email",required:true,value:v||""});
// 아래쪽 작은 글자: 비밀번호 찾기 · 비밀번호 변경하기
const typedEmail = () => { const i = modal && modal.querySelector("input[name=email]"); return i ? i.value.trim() : ""; };
const pwLinks = () => h("div",{class:"acc-links"},
  h("button",{type:"button",class:"linkish",onclick:()=>openAuth("find",{email:typedEmail()})},"비밀번호 찾기"),
  h("span",{"aria-hidden":"true"},"·"),
  h("button",{type:"button",class:"linkish",onclick:()=>openAuth("change",{email:typedEmail()})},"비밀번호 변경하기"));

function openAuth(screen, opt){
  opt = opt || {};
  if (!F.READY){
    const d = openModal();
    return d.replaceChildren(h("div",{class:"login-in"}, h("div",{class:"acc-h"}, h("h2",null,"준비 중이에요"), xBtn()),
      h("p",{class:"muted"},"로그인과 가입은 곧 열려요. 지금은 로그인 없이 문제를 풀 수 있어요.")));
  }
  const d = modal && !modal.__lock ? modal : openModal();
  const err = errBox();
  const googleBtn = label => h("button",{type:"button",class:"btn g-btn",onclick:async e=>{ setErr(err);
      try{ A.busy = true; const u = await busy(e.currentTarget, F.signInGoogle); A.busy = false; if (!u) return; closeModal(); await afterLogin(); }
      catch(x){ A.busy = false; setErr(err, x); } }}, GOOGLE_G(), label);
  const S2 = {
    join: () => [
      h("div",{class:"acc-h"}, h("h2",null,"가입하기"), xBtn()),
      h("p",{class:"muted small"},"보호자(만 14세 이상)가 가입하고, 아이들은 계정 안에 '사용자'로 만들어요."),
      h("div",{class:"acc-col"},
        h("button",{type:"button",class:"btn primary",onclick:()=>openAuth("joinEmail")},"✉ 이메일로 가입하기"),
        googleBtn("Google로 가입하기")),
      err,
      h("p",{class:"small muted acc-alt"},"이미 계정이 있나요? ", h("button",{type:"button",class:"linkish strong",onclick:()=>openAuth("login")},"로그인")),
      pwLinks()],
    joinEmail: () => {
      const f = h("form",{class:"acc-col",onsubmit:async e=>{ e.preventDefault(); setErr(err);
          const email = f.email.value.trim(), pw = f.pw.value, pw2 = f.pw2.value;
          if (pw !== pw2) return setErr(err,"비밀번호가 서로 달라요.");
          try{ A.busy = true; await busy(f.querySelector("[type=submit]"), ()=>F.signUpEmail(email, pw)); openAuth("verify"); }
          catch(x){ setErr(err, x); } finally { A.busy = false; } }},
        emailField(opt.email), pwField("pw","비밀번호 (6자 이상)","new-password"), pwField("pw2","비밀번호 한 번 더","new-password"),
        err, h("button",{type:"submit",class:"btn primary"},"인증 메일 받기"));
      return [h("div",{class:"acc-h"}, h("button",{type:"button",class:"back",onclick:()=>openAuth("join"),"aria-label":"뒤로"},"‹"), h("h2",null,"이메일로 가입하기"), xBtn()),
        h("p",{class:"muted small"},"적은 이메일로 인증 메일을 보내요. 메일 속 버튼을 눌러야 가입이 끝나요."), f];
    },
    verify: () => {
      const u = F.auth.currentUser;
      return [h("div",{class:"acc-h"}, h("h2",null,"이메일을 인증해 주세요"), xBtn()),
        h("div",{class:"verify-box"}, h("div",{class:"v-icon","aria-hidden":"true"},"✉"),
          h("p",null, h("b",null, u ? u.email : ""), h("br"), "로 인증 메일을 보냈어요."),
          h("p",{class:"small muted"},"메일함에서 [이메일 인증] 버튼을 누른 뒤, 아래 버튼을 눌러 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.")),
        err,
        h("div",{class:"acc-col"},
          h("button",{type:"button",class:"btn primary",onclick:async e=>{ setErr(err);
            try{ const v = await busy(e.currentTarget, async ()=>(await F.refreshUser()).emailVerified);
              if (!v) return setErr(err,"아직 인증되지 않았어요. 메일 속 버튼을 눌렀는지 확인해 주세요.");
              closeModal(); await afterLogin(); }catch(x){ setErr(err,x); } }},"인증했어요"),
          h("button",{type:"button",class:"btn",onclick:async e=>{ setErr(err);
            try{ await busy(e.currentTarget, F.resendVerify); toast("인증 메일을 다시 보냈어요"); }catch(x){ setErr(err,x); } }},"메일 다시 보내기")),
        h("p",{class:"small muted acc-alt"}, h("button",{type:"button",class:"linkish",onclick:async ()=>{ await F.logout(); openAuth("join"); }},"다른 이메일로 가입하기"))];
    },
    login: () => {
      const f = h("form",{class:"acc-col",onsubmit:async e=>{ e.preventDefault(); setErr(err);
          try{ A.busy = true; const u = await busy(f.querySelector("[type=submit]"), ()=>F.signInEmail(f.email.value.trim(), f.pw.value));
            A.busy = false;
            if (!u.emailVerified){ await F.resendVerify().catch(()=>{}); return openAuth("verify"); }
            closeModal(); await afterLogin(); }
          catch(x){ A.busy = false; setErr(err, x); } }},
        emailField(opt.email), pwField("pw","비밀번호"), err, h("button",{type:"submit",class:"btn primary"},"로그인"));
      return [h("div",{class:"acc-h"}, h("h2",null,"로그인"), xBtn()), f,
        h("div",{class:"or"}, h("span",null,"또는")), h("div",{class:"acc-col"}, googleBtn("Google로 로그인")),
        h("p",{class:"small muted acc-alt"},"처음이에요? ", h("button",{type:"button",class:"linkish strong",onclick:()=>openAuth("join")},"가입하기")),
        pwLinks()];
    },
    // 비밀번호 찾기: 아이디(이메일)를 알아야 찾을 수 있다 → 그 이메일로 새 비밀번호를 정하는 메일을 보낸다
    find: () => {
      const done = h("p",{class:"ok",role:"status"});
      const f = h("form",{class:"acc-col",onsubmit:async e=>{ e.preventDefault(); setErr(err); done.textContent = "";
          try{ await busy(f.querySelector("[type=submit]"), ()=>F.resetPassword(f.email.value.trim()));
            done.textContent = `${f.email.value.trim()} 로 비밀번호를 새로 정하는 메일을 보냈어요. 메일 속 버튼을 눌러 새 비밀번호를 정해 주세요.`; }
          catch(x){ setErr(err, x); } }},
        emailField(opt.email), err, done, h("button",{type:"submit",class:"btn primary"},"메일 보내기"));
      return [h("div",{class:"acc-h"}, h("button",{type:"button",class:"back",onclick:()=>openAuth("login"),"aria-label":"뒤로"},"‹"), h("h2",null,"비밀번호 찾기"), xBtn()),
        h("p",{class:"muted small"},"가입한 이메일(아이디)을 넣어 주세요. 그 이메일로 비밀번호를 바꾸는 메일을 보내요. 구글로 가입했다면 구글 계정 비밀번호를 써요."), f];
    },
    change: () => {
      const f = h("form",{class:"acc-col",onsubmit:async e=>{ e.preventDefault(); setErr(err);
          const email = f.email.value.trim();
          if (f.npw.value !== f.npw2.value) return setErr(err,"바꿀 비밀번호가 서로 달라요.");
          if (f.npw.value === f.cur.value) return setErr(err,"지금 비밀번호와 다른 비밀번호로 정해 주세요.");
          const wasIn = A.user && A.user.email === email;
          try{ A.busy = true; await busy(f.querySelector("[type=submit]"), ()=>F.changePassword(email, f.cur.value, f.npw.value));
            if (!wasIn){ await F.logout(); A.busy = false; toast("비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요."); return openAuth("login",{email}); }
            A.busy = false; closeModal(); toast("비밀번호를 바꿨어요"); }
          catch(x){ A.busy = false; setErr(err, x); } }},
        emailField(opt.email || (A.user && F.providerOf(A.user)==="email" ? A.user.email : "")),
        pwField("cur","지금 비밀번호"), pwField("npw","바꿀 비밀번호 (6자 이상)","new-password"), pwField("npw2","바꿀 비밀번호 한 번 더","new-password"),
        err, h("button",{type:"submit",class:"btn primary"},"비밀번호 바꾸기"));
      return [h("div",{class:"acc-h"}, h("button",{type:"button",class:"back",onclick:()=>openAuth("login"),"aria-label":"뒤로"},"‹"), h("h2",null,"비밀번호 변경하기"), xBtn()),
        h("p",{class:"muted small"},"이메일로 가입한 계정만 바꿀 수 있어요."), f];
    },
  };
  d.replaceChildren(h("div",{class:"login-in"}, ...(S2[screen] || S2.login)()));
  const first = d.querySelector("input:not([value]), input[value='']") || d.querySelector("input");
  if (first) first.focus();
}

/* ---------- 약관 (legal/terms · legal/consent · legal/privacy) ---------- */
async function loadLegal(){
  if (A.legal) return A.legal;
  const out = {};
  await Promise.all(["terms","consent","privacy"].map(async k=>{ const s = await fs.getDoc(fs.doc(F.db,"legal",k)); out[k] = s.exists() ? s.data() : null; }));
  return (A.legal = out);
}
// 다시 동의가 필요한가: 동의한 적이 없거나, 관리자가 '다시 동의 받기'로 올린 새 버전이 있으면
function needConsent(acc, legal){
  if (!acc || !acc.agreed) return true;
  return ["terms","consent"].some(k=>legal[k] && legal[k].reconsent && (legal[k].version||1) > (acc.agreed[k]||0));
}

/* ---------- 로그인 뒤: 계정 확인 → (약관 동의 → 첫 사용자) → 사용자 고르기 ---------- */
async function afterLogin(opt){
  opt = opt || {};
  const u = F.auth.currentUser; if (!u) return;
  A.user = u; renderHeader(S.nav||"");
  if (F.providerOf(u)==="email" && !u.emailVerified){ renderHeader(""); return opt.silent ? null : openAuth("verify"); }
  let snap;
  try{ snap = await fs.getDoc(accRef()); }catch(e){ toast(F.errText(e)); return; }
  A.account = snap.exists() ? snap.data() : null;
  if (A.account && A.account.status === "blocked"){
    await F.logout(); resetAccount();
    const d = openModal();
    return d.replaceChildren(h("div",{class:"login-in"}, h("div",{class:"acc-h"}, h("h2",null,"이용이 정지된 계정이에요"), xBtn()),
      h("p",{class:"muted"},"궁금한 점은 contact@brown-crab.com 으로 알려 주세요.")));
  }
  const legal = await loadLegal().catch(()=>({}));
  if (needConsent(A.account, legal)) return openConsent(legal, !!A.account);
  fs.updateDoc(accRef(), {lastLoginAt:fs.serverTimestamp(), email:u.email||""}).catch(()=>{});
  await loadProfiles();
  if (!A.profiles.length) return openProfileForm(null, {first:true});
  // 새로 로그인하면 늘 누구로 들어갈지 고른다. 새로고침은 고른 사용자를 그대로 쓴다
  const saved = store.get(pidKey());
  if (opt.silent && saved && A.profiles.some(p=>p.id===saved)) return selectProfile(saved, {quiet:true});
  route();
  openPicker();
}
async function loadProfiles(){
  const qs = await fs.getDocs(profCol());
  A.profiles = qs.docs.map(d=>({id:d.id, ...d.data()})).sort((a,b)=>a.id.localeCompare(b.id));
}
function resetAccount(){ A.user = null; A.account = null; A.profiles = []; A.cur = null; A.plays = []; }

function openConsent(legal, again){
  const d = openModal(true);
  const missing = !legal.terms || !legal.consent || !legal.privacy;
  const chk = {terms:false, consent:false};
  const err = errBox();
  const next = h("button",{type:"button",class:"btn primary",disabled:true,onclick:async e=>{ setErr(err);
      try{ await busy(e.currentTarget, async ()=>{
          const agreed = {terms:legal.terms.version||1, consent:legal.consent.version||1, privacy:(legal.privacy&&legal.privacy.version)||1, at:Date.now()};
          const u = A.user;
          if (A.account) await fs.updateDoc(accRef(), {agreed, lastLoginAt:fs.serverTimestamp()});
          else await fs.setDoc(accRef(), {email:u.email||"", provider:F.providerOf(u), status:"active", createdAt:fs.serverTimestamp(), lastLoginAt:fs.serverTimestamp(), agreed});
          A.account = {...(A.account||{}), agreed}; });
        d.__lock = false; closeModal(); await afterLogin(); }
      catch(x){ setErr(err, x); } }},"동의하고 다음");
  const sync = () => { next.disabled = !(chk.terms && chk.consent); all.checked = chk.terms && chk.consent; };
  const all = h("input",{type:"checkbox",onchange:e=>{ chk.terms = chk.consent = e.target.checked; boxes.forEach(b=>b.checked=e.target.checked); sync(); }});
  const boxes = [];
  const row = (key, label) => {
    const cb = h("input",{type:"checkbox",onchange:e=>{ chk[key] = e.target.checked; sync(); }}); boxes.push(cb);
    const body = h("div",{class:"legal-txt",hidden:true}, legal[key] ? legal[key].body : "");
    return h("div",{class:"cs-row"},
      h("label",{class:"cs-l"}, cb, h("span",null, h("b",{class:"req"},"[필수] "), label)),
      h("button",{type:"button",class:"linkish small",onclick:e=>{ body.hidden = !body.hidden; e.currentTarget.textContent = body.hidden ? "보기" : "접기"; }},"보기"),
      body);
  };
  // 개인정보 처리방침: 동의 항목이 아니라 안내 → 체크박스 자리를 비워 글자 시작을 [필수]와 맞춤
  const ppRow = (text) => {
    const body = h("div",{class:"legal-txt",hidden:true}, text);
    return h("div",{class:"cs-row"},
      h("div",{class:"cs-l cs-info"}, h("span",{class:"cs-gap","aria-hidden":"true"}), h("span",null,"개인정보 처리방침")),
      h("button",{type:"button",class:"linkish small",onclick:e=>{ body.hidden = !body.hidden; e.currentTarget.textContent = body.hidden ? "보기" : "접기"; }},"보기"),
      body);
  };
  d.replaceChildren(h("div",{class:"login-in consent"},
    h("div",{class:"acc-h"}, h("h2",null, again ? "약관이 바뀌었어요" : "약관 동의"), h("span",{class:"step"},"1 / 2")),
    h("p",{class:"muted small"}, again ? "바뀐 약관을 읽고 다시 동의해 주세요." : "책자람을 쓰려면 아래 내용에 동의해 주세요."),
    missing ? h("p",{class:"err"},"약관을 아직 준비하지 못했어요. 잠시 후 다시 해 주세요.") : [
      h("label",{class:"cs-all"}, all, h("b",null,"모두 동의합니다")),
      row("terms","서비스 이용약관"),
      row("consent","개인정보 수집·이용 동의"),
      ppRow(legal.privacy.body)],
    err,
    h("div",{class:"row acc-foot"},
      h("button",{type:"button",class:"btn",onclick:async ()=>{ d.__lock = false; closeModal(); await F.logout(); resetAccount(); route(); }},"나중에 하기"),
      next)));
}

/* ---------- 사용자 만들기 · 고치기 (이름 + 캐릭터) ---------- */
function localHistory(){
  const hist = (()=>{ try{ const v = JSON.parse(localStorage.getItem("chaekoreum:history")); return Array.isArray(v) ? v : []; }catch{ return []; } })();
  const solvedL = (()=>{ try{ const v = JSON.parse(localStorage.getItem("chaekoreum:solved")); return v && typeof v==="object" ? v : {}; }catch{ return {}; } })();
  const favL = (()=>{ try{ const v = JSON.parse(localStorage.getItem("chaekoreum:fav")); return Array.isArray(v) ? v : []; }catch{ return []; } })();
  const oldP = (()=>{ try{ return JSON.parse(localStorage.getItem("chaekoreum:profile")); }catch{ return null; } })();
  return {hist, solved:solvedL, fav:favL, profile:oldP, any: hist.length || Object.keys(solvedL).length || favL.length};
}
function openProfileForm(p, opt){
  opt = opt || {};
  const isNew = !p;
  const local = isNew && opt.first ? localHistory() : {any:false};
  const d = openModal(!!opt.first);
  let pick = (p && p.avatar) || (local.profile && local.profile.avatar) || 1;
  const err = errBox();
  const input = h("input",{type:"text",class:"field",maxlength:"12",placeholder:"이름 (예: 은유)",value:(p && p.name) || (local.profile && local.profile.name) || "",required:true});
  const grid = h("div",{class:"avs",role:"radiogroup","aria-label":"캐릭터"});
  const drawAv = () => grid.replaceChildren(...AVATARS.map(n=>h("button",{type:"button",class:"av-pick",role:"radio","aria-checked":String(pick===n),"aria-label":`캐릭터 ${n}`,
    onclick:()=>{ pick=n; drawAv(); }}, avatarEl({name:input.value||"?",avatar:n}))));
  drawAv();
  const imp = local.any ? h("input",{type:"checkbox",checked:true}) : null;
  const f = h("form",{class:"login-in",onsubmit:async e=>{ e.preventDefault(); setErr(err);
      const name = input.value.trim(); if (!name){ input.focus(); return setErr(err,"이름을 넣어 주세요."); }
      try{ await busy(f.querySelector("[type=submit]"), async ()=>{
          if (isNew){
            const used = new Set(A.profiles.map(x=>x.id));
            const pid = ["p1","p2","p3","p4","p5"].find(x=>!used.has(x));
            if (!pid) throw new Error(`사용자는 ${MAX_PROFILES}명까지 만들 수 있어요.`);
            const data = {name, avatar:pick, createdAt:Date.now(), favs:[], solved:{}, wrong:{}, stats:{plays:0, right:0, total:0}};
            if (imp && imp.checked){
              data.favs = local.fav.filter(x=>x && x.id); data.solved = local.solved;
              data.stats = local.hist.reduce((s,x)=>({plays:s.plays+1, right:s.right+(x.score||0), total:s.total+(x.total||0)}), {plays:0,right:0,total:0});
            }
            await fs.setDoc(profRef(pid), data);
            if (imp && imp.checked && local.hist.length){
              for (let i=0;i<local.hist.length;i+=400){
                const b = fs.writeBatch(F.db);
                local.hist.slice(i,i+400).forEach(x=>{ if (x && x.bookId) b.set(fs.doc(playCol(pid)), {bookId:x.bookId, part:x.part||"all", label:x.label||"", score:x.score||0, total:x.total||0, at:x.at||Date.now(), wrongIds:[]}); });
                await b.commit();
              }
              ["history","solved","fav","profile"].forEach(k=>{ try{ localStorage.removeItem("chaekoreum:"+k); }catch{} });
              try{ for (let i=localStorage.length-1;i>=0;i--){ const k=localStorage.key(i)||""; if (/^chaekoreum:(best|last):/.test(k)) localStorage.removeItem(k); } }catch{}
            }
            await loadProfiles();
            d.__lock = false; closeModal();
            await selectProfile(pid);
            toast(opt.first ? `${name}, 반가워요!` : `${name} 사용자를 만들었어요`);
          } else {
            await fs.updateDoc(profRef(p.id), {name, avatar:pick});
            Object.assign(A.profiles.find(x=>x.id===p.id)||{}, {name, avatar:pick});
            if (A.cur && A.cur.id===p.id) Object.assign(A.cur, {name, avatar:pick});
            closeModal(); toast("저장했어요"); route();
          } }); }
      catch(x){ setErr(err, x); } }},
    h("div",{class:"acc-h"}, h("h2",null, opt.first ? "첫 사용자 만들기" : isNew ? "사용자 추가하기" : "사용자 고치기"),
      opt.first ? h("span",{class:"step"},"2 / 2") : xBtn()),
    h("p",{class:"muted small"}, opt.first
      ? "책을 읽을 사람의 이름과 캐릭터를 정해 주세요. 독서기록·포인트·즐겨찾기는 사용자마다 따로 모여요. 나중에 사용자를 더 만들 수 있어요(최대 5명)."
      : "이메일이 없는 아이도 이름과 캐릭터만 정하면 따로 기록을 모을 수 있어요."),
    h("label",{class:"small"},"이름 (사이트에서 보이는 이름)", input),
    h("div",{class:"small",style:"margin-top:10px"},"캐릭터"), grid,
    imp ? h("label",{class:"imp small"}, imp, h("span",null,`이 기기에 있던 기록 가져오기 (푼 기록 ${local.hist.length}번, 즐겨찾기 ${local.fav.length}권)`)) : null,
    err,
    h("div",{class:"row acc-foot"},
      opt.first ? h("button",{type:"button",class:"btn",onclick:async ()=>{ d.__lock = false; closeModal(); await F.logout(); resetAccount(); route(); }},"로그아웃")
        : h("button",{type:"button",class:"btn",onclick:closeModal},"취소"),
      h("button",{type:"submit",class:"btn primary"}, isNew ? "만들기" : "저장")));
  d.replaceChildren(f);
  input.focus();
}

/* ---------- 도서 신청: 책자람에 없는 책을 신청한다 (accounts/{uid}/requests/{제목}, 백오피스 '도서 신청' 탭에서 확인) ---------- */
const reqCol = () => fs.collection(F.db, "accounts", A.user.uid, "requests");
// 띄어쓰기·문장 부호를 뺀 제목이 문서 이름 → 한 계정이 같은 책을 두 번 신청하지 않고, 백오피스는 이 이름으로 신청을 묶는다
const reqKey = t => String(t||"").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
function openBookRequest(title){
  if (!profile()){ toast("로그인하면 책을 신청할 수 있어요"); return A.user ? afterLogin() : openAuth("login"); }
  const d = openModal();
  const err = errBox();
  const field = (name, max, ph, v) => h("input",{type:"text",class:"field",name,maxlength:max,placeholder:ph,value:v||"",autocomplete:"off"});
  const t = field("t","100","예: 긴긴밤", (title||"").slice(0,100)), a = field("a","60","몰라도 괜찮아요"), p = field("p","60","몰라도 괜찮아요");
  const memo = h("textarea",{class:"field",name:"memo",maxlength:"300",rows:"3",placeholder:"예: 시리즈 2권도 읽고 싶어요"});
  const f = h("form",{class:"login-in",onsubmit:async e=>{ e.preventDefault(); setErr(err);
      const key = reqKey(t.value);
      if (!key){ t.focus(); return setErr(err,"책 제목을 넣어 주세요."); }
      if (S.books.some(b=>reqKey(b.title)===key)) return setErr(err,"이미 책자람에 있는 책이에요. 도서목록에서 찾아보세요.");
      try{
        const isNew = await busy(f.querySelector("[type=submit]"), async ()=>{
          const ref = fs.doc(reqCol(), key);
          if ((await fs.getDoc(ref)).exists()) return false;
          await fs.setDoc(ref, {t:t.value.trim(), a:a.value.trim(), p:p.value.trim(), memo:memo.value.trim(), status:"new", at:fs.serverTimestamp()});
          return true; });
        if (!isNew) return setErr(err,"이미 신청한 책이에요. 조금만 기다려 주세요.");
        if (modal===d) closeModal();
        toast("도서 신청을 보냈어요"); }
      catch(x){ setErr(err, x); } }},
    h("div",{class:"acc-h"}, h("h2",null,"도서 신청"), xBtn()),
    h("p",{class:"muted small"},"책자람에서 만나고 싶은 책을 알려 주세요. 확인한 뒤 준비할게요."),
    h("label",{class:"small"},"책 제목 (꼭 넣어 주세요)", t),
    h("label",{class:"small"},"지은이", a),
    h("label",{class:"small"},"출판사", p),
    h("label",{class:"small"},"하고 싶은 말", memo),
    err,
    h("div",{class:"row acc-foot"}, h("button",{type:"button",class:"btn",onclick:closeModal},"취소"), h("button",{type:"submit",class:"btn primary"},"신청하기")));
  d.replaceChildren(f);
  (t.value ? a : t).focus();
}
async function deleteRequests(){
  const qs = await fs.getDocs(reqCol());
  for (let i=0;i<qs.docs.length;i+=400){ const b = fs.writeBatch(F.db); qs.docs.slice(i,i+400).forEach(x=>b.delete(x.ref)); await b.commit(); }
}

/* ---------- 누가 읽을까요? (사용자 고르기) ---------- */
function openPicker(){
  if (!A.user) return openAuth("login");
  const d = openModal(!A.cur);
  d.classList.add("picker");
  d.replaceChildren(h("div",{class:"login-in"},
    h("div",{class:"acc-h"}, h("h2",null,"누가 읽을까요?"), A.cur ? xBtn() : null),
    h("div",{class:"pk-grid"},
      A.profiles.map(p=>h("button",{type:"button",class:"pk"+(A.cur&&A.cur.id===p.id?" on":""),onclick:async ()=>{ d.__lock=false; closeModal(); await selectProfile(p.id); }},
        avatarEl(p,"lg"), h("b",null,p.name))),
      A.profiles.length < MAX_PROFILES ? h("button",{type:"button",class:"pk add",onclick:()=>{ d.__lock=false; openProfileForm(null); }},
        h("span",{class:"avatar lg add-av","aria-hidden":"true"},"+"), h("b",null,"사용자 추가")) : null),
    h("div",{class:"row acc-foot"},
      h("button",{type:"button",class:"btn sm",onclick:()=>{ d.__lock=false; closeModal(); location.hash = "account"; }},"사용자 관리"),
      h("button",{type:"button",class:"btn sm",onclick:()=>{ d.__lock=false; closeModal(); doLogout(); }},"로그아웃"))));
}
async function selectProfile(pid, opt){
  const p = A.profiles.find(x=>x.id===pid); if (!p) return;
  A.cur = {favs:[], solved:{}, wrong:{}, stats:{plays:0,right:0,total:0}, ...p};
  store.set(pidKey(), pid);
  try{
    const qs = await fs.getDocs(fs.query(playCol(pid), fs.orderBy("at","desc"), fs.limit(500)));
    A.plays = qs.docs.map(d=>({id:d.id, ...d.data()})).reverse();
  }catch(e){ A.plays = []; }
  fs.updateDoc(profRef(pid), {lastAt:Date.now()}).catch(()=>{});
  if (!(opt && opt.quiet)) toast(`${p.name}(으)로 들어왔어요`);
  route();
}
async function doLogout(){
  if (playing() ? !await askLeave() : !confirm("로그아웃할까요?")) return;
  location.hash = ""; // 먼저 홈으로 옮긴다 (로그아웃 알림이 풀기 화면을 다시 열지 않게)
  await F.logout(); resetAccount(); toast("로그아웃했어요"); route();
}
// 사용자 문서 일부 고치기 (즐겨찾기 등)
function saveProfile(patch){
  if (!A.user || !A.cur) return;
  fs.updateDoc(profRef(A.cur.id), patch).catch(e=>toast(F.errText(e)));
}
// 한 판 끝: 푼 기록 1개 + 맞힌 문제 · 오답노트 · 통계 · 포인트. 돌려주는 값 = 포인트 결과 (틀린 문제 다시 풀기는 null)
const ptLines = r => r.lines.map(x=>({no:x.no, pct:x.pct, tries:x.tries, p:x.p}));
function saveResult(p){
  const cur = A.cur, bid = p.book.id;
  const sv = {...solved()}, have = new Set(sv[bid]||[]);
  const wr = {...wrongNote()}, wrong = new Set(wr[bid]||[]);
  p.list.forEach((q,i)=>{ if (p.answers[i]===q.answer){ have.add(q.id); wrong.delete(q.id); } else wrong.add(q.id); });
  sv[bid] = [...have];
  if (wrong.size) wr[bid] = [...wrong]; else delete wr[bid];
  cur.solved = sv; cur.wrong = wr;
  const patch = {solved:sv, wrong:wr, lastAt:Date.now()};
  let pt = null;
  if (!p.retry){
    // 챕터마다 [맞힌 수, 낸 문제 수]
    const chs = {};
    p.list.forEach((q,i)=>{ const c = chs[q.chapter] || (chs[q.chapter] = [0,0]); c[1]++; if (p.answers[i]===q.answer) c[0]++; });
    const at = Date.now();
    const prevPts = cur.pts, st = ptsState();
    pt = PT.applyPlay(st, bid, chs, at);
    cur.pts = patch.pts = st;
    const rec = {bookId:bid, title:p.book.title, part:p.part, n:p.n, label:p.label, score:p.right, total:p.list.length, at, wrongIds:p.wrong.map(q=>q.id),
      qids:p.list.map(q=>q.id), chs, pt:pt.gained, ptTotal:st.total,
      // 포인트 사유 (백오피스 '포인트 받은 이력'): 챕터별 {no 장, pct 정답률, tries 시도 차례, p 계산 P}, 꾸준함 보너스, 하루 한도
      //  ※ Firestore 는 배열 안의 배열을 못 받는다(저장 전체가 실패함) — 줄마다 꼭 객체로 넣을 것
      ptd:{l:ptLines(pt), b:pt.bonus?pt.bonus.p:0, bd:pt.bonus?pt.bonus.days:0, raw:pt.raw||0, cap:!!pt.capped, short:!!pt.short, asked:p.list.length}};
    A.plays.push(rec);
    const stt = cur.stats || {plays:0,right:0,total:0};
    cur.stats = patch.stats = {plays:(stt.plays||0)+1, right:(stt.right||0)+rec.score, total:(stt.total||0)+rec.total};
    const pf = A.profiles.find(x=>x.id===cur.id); if (pf) pf.pts = st;
    // 저장 직전에 서버의 포인트를 다시 읽는다: 관리자가 넣은 포인트·다른 기기에서 받은 포인트를 이 기기의 예전 값으로 덮어쓰지 않도록
    const before = JSON.stringify(PT.normPts(prevPts)), pid = cur.id;
    (async()=>{
      try{
        const snap = await fs.getDoc(profRef(pid)), fp = snap.exists() && snap.data().pts;
        if (fp && JSON.stringify(PT.normPts(fp)) !== before){
          const st2 = PT.normPts(fp), pt2 = PT.applyPlay(st2, bid, chs, at);
          Object.assign(rec, {pt:pt2.gained, ptTotal:st2.total, ptd:{...rec.ptd, l:ptLines(pt2), b:pt2.bonus?pt2.bonus.p:0, bd:pt2.bonus?pt2.bonus.days:0, raw:pt2.raw||0, cap:!!pt2.capped}});
          patch.pts = st2; if (A.cur && A.cur.id===pid){ A.cur.pts = st2; renderHeader(S.nav||""); } if (pf) pf.pts = st2;
        }
      }catch(e){}
      // 푼 기록과 사용자 문서(포인트·맞힌 문제)를 한꺼번에 저장. 실패하면 조용히 넘어가지 않고 꼭 알린다
      try{
        const b = fs.writeBatch(F.db);
        b.set(fs.doc(playCol(pid)), rec); b.update(profRef(pid), patch);
        await b.commit();
      }catch(e){ console.error("풀이 기록 저장 실패", e); toast("기록을 저장하지 못했어요. " + F.errText(e)); }
    })();
    renderHeader(S.nav||"");
    return pt;
  }
  saveProfile(patch);
  renderHeader(S.nav||"");
  return pt;
}

/* ---------- 내 방 (#room): room.js 가 그린다. 방은 사용자 문서의 room, 산 물건은 inv {아이템id: 개수}, 쓴 포인트는 pts.spent ---------- */
const invOf = () => (A.cur && A.cur.inv && typeof A.cur.inv==="object") ? A.cur.inv : {};
function syncProfileList(keys){ const pf = A.profiles.find(x=>x.id===A.cur.id); if (pf) keys.forEach(k=>pf[k] = A.cur[k]); }
// 시험 모드: 관리자 계정(admins/{이메일} 문서가 있는 계정)의 '최상빈' 사용자만. 포인트·단계 상관없이 사고, 방 크기를 직접 고른다.
const TEST_NAME = "최상빈";
async function isAdminUser(){
  if (A.adminChecked===A.user?.uid) return A.isAdmin;
  let ok = false;
  try{ if (A.user?.email){ const s = await fs.getDoc(fs.doc(F.db, "admins", A.user.email)); ok = s.exists(); } }catch{}
  A.adminChecked = A.user?.uid; A.isAdmin = ok; return ok;
}
async function roomPage(){
  if (!profile()) return show(h("section",{class:"booklist"}, ...needLogin("내 방")));
  const cfg = await roomConfig();
  const test = profile() && profile().name===TEST_NAME && await isAdminUser();
  if (!profile() || S.nav!=="room") return;
  const nRead = roomReadCount();
  const byId = Object.fromEntries(S.books.map(b=>[b.id,b]));
  const lv = growth(totalStars(new Set(Object.keys(byId))), solvedCount(), [...readBookIds()].filter(id=>byId[id]).length);
  const pid = A.cur.id;
  const same = () => A.cur && A.cur.id===pid;
  const tKey = "rmTestSize:"+pid, tSize = test ? Number(localStorage.getItem(tKey))||0 : 0;
  roomView(app, {
    name: profile().name, nRead, stage: lv.stage, config: cfg,
    size: tSize || PT.roomSize(nRead, cfg.sizes), next: tSize ? null : PT.nextRoom(nRead, cfg.sizes),
    test: test ? { sizes: [...new Set(cfg.sizes.map(x=>x[1]))].sort((a,b)=>a-b), setSize: n => { localStorage.setItem(tKey, String(n)); roomPage(); } } : null,
    saved: A.cur.room || null,
    balance: () => points(),
    inv: () => invOf(),
    save: room => { if (!same()) return; A.cur.room = room; syncProfileList(["room"]); saveProfile({room}); },
    buy: async it => {
      if (!same()) return {ok:false, msg:"사용자가 바뀌었어요"};
      if (!it.price && !it.slot) return {ok:false, msg:"기본으로 있는 물건이에요"};
      if (test){ const inv = {...invOf(), [it.id]: (invOf()[it.id]||0) + 1};
        try{ await fs.updateDoc(profRef(pid), {inv}); }catch(e){ return {ok:false, msg:F.errText(e)}; }
        A.cur.inv = inv; syncProfileList(["inv"]); return {ok:true, free:true}; }
      if (points() < it.price) return {ok:false, msg:`포인트가 ${it.price - points()}P 모자라요`};
      let st = ptsState();
      try{ const snap = await fs.getDoc(profRef(pid)); if (snap.exists() && snap.data().pts) st = PT.normPts(snap.data().pts); }catch(e){}
      if (PT.balanceOf(st) < it.price) return {ok:false, msg:`포인트가 ${it.price - PT.balanceOf(st)}P 모자라요`};
      st.spent = (st.spent||0) + it.price;
      const inv = {...invOf(), [it.id]: (invOf()[it.id]||0) + 1};
      try{ await fs.updateDoc(profRef(pid), {pts:st, inv}); }catch(e){ return {ok:false, msg:F.errText(e)}; }
      A.cur.pts = st; A.cur.inv = inv; syncProfileList(["pts","inv"]); renderHeader(S.nav);
      return {ok:true};
    },
  });
}

/* ---------- 계정 설정 · 사용자 관리 (#account) ---------- */
function accountView(){
  if (!A.user) return show(h("section",{class:"booklist"}, ...needLogin("계정 설정")));
  const u = A.user, prov = F.providerOf(u);
  const joined = A.account && A.account.createdAt ? new Date(tsMs(A.account.createdAt)).toLocaleDateString("ko-KR") : "";
  show(h("section",{class:"acc-page"},
    h("div",{class:"hello"}, h("h1",null,"계정 설정")),
    h("div",{class:"acc-card"},
      h("h2",null,"사용자 ", h("span",{class:"sh-n"}, `${A.profiles.length} / ${MAX_PROFILES}`)),
      h("p",{class:"small muted"},"한 계정에 사용자를 5명까지 만들 수 있어요. 독서기록·포인트·즐겨찾기는 사용자마다 따로예요. 사용자는 1명 이상 있어야 해요."),
      h("ul",{class:"pf-list"}, A.profiles.map(p=>{
        const st = p.stats || {};
        return h("li",null, avatarEl(p,"sm"),
          h("div",{class:"pf-t"}, h("b",null,p.name, A.cur&&A.cur.id===p.id ? h("span",{class:"tag acc"},"지금") : null),
            h("small",null, `푼 횟수 ${st.plays||0}번 · ${PT.balanceOf(p.pts).toLocaleString("ko-KR")}P`)),
          h("div",{class:"pf-b"},
            A.cur&&A.cur.id===p.id ? null : h("button",{type:"button",class:"btn sm",onclick:()=>selectProfile(p.id)},"이 사용자로"),
            h("button",{type:"button",class:"btn sm",onclick:()=>openProfileForm(p)},"고치기"),
            h("button",{type:"button",class:"btn sm danger",disabled:A.profiles.length<=1,title:A.profiles.length<=1?"사용자는 1명 이상 있어야 해요":null,onclick:()=>deleteProfile(p)},"삭제")));
      })),
      A.profiles.length < MAX_PROFILES ? h("button",{type:"button",class:"btn primary",onclick:()=>openProfileForm(null)},"+ 사용자 추가하기") : h("p",{class:"small muted"},"사용자를 5명 모두 만들었어요.")),
    h("div",{class:"acc-card"},
      h("h2",null,"로그인 정보"),
      h("dl",{class:"acc-dl"},
        h("dt",null,"아이디(이메일)"), h("dd",null, u.email||"—"),
        h("dt",null,"가입 방법"), h("dd",null, prov==="google" ? "구글" : "이메일"),
        joined ? [h("dt",null,"가입일"), h("dd",null, joined)] : null),
      h("div",{class:"row"},
        prov==="email" ? h("button",{type:"button",class:"btn sm",onclick:()=>openAuth("change",{email:u.email})},"비밀번호 변경하기") : null,
        h("button",{type:"button",class:"btn sm",onclick:doLogout},"로그아웃"))),
    h("div",{class:"acc-card"},
      h("h2",null,"약관"),
      h("div",{class:"row"}, h("a",{class:"btn sm",href:"#terms"},"서비스 이용약관"), h("a",{class:"btn sm",href:"#privacy"},"개인정보 처리방침"))),
    h("div",{class:"acc-card danger-zone"},
      h("h2",null,"계정 삭제 (탈퇴)"),
      h("p",{class:"small muted"},"계정을 지우면 이 계정의 사용자 ", h("b",null,`${A.profiles.length}명`), "과 모든 독서기록·포인트·즐겨찾기가 함께 지워지고 되살릴 수 없어요. 사용자 한 명만 지우려면 위의 [삭제]를 누르세요."),
      h("button",{type:"button",class:"btn sm danger",onclick:openDeleteAccount},"계정 삭제하기"))));
}
async function deletePlays(pid){
  for (;;){
    const qs = await fs.getDocs(fs.query(playCol(pid), fs.limit(400)));
    if (qs.empty) break;
    const b = fs.writeBatch(F.db); qs.docs.forEach(d=>b.delete(d.ref)); await b.commit();
  }
}
async function deleteProfile(p){
  if (A.profiles.length <= 1) return toast("사용자는 1명 이상 있어야 해요");
  if (!confirm(`'${p.name}' 사용자를 지울까요?\n이 사용자의 독서기록, 포인트, 즐겨찾기가 모두 지워지고 되살릴 수 없어요.`)) return;
  try{
    await deletePlays(p.id); await DY.deleteDiary(profRef(p.id)); await fs.deleteDoc(profRef(p.id));
    A.profiles = A.profiles.filter(x=>x.id!==p.id);
    toast(`'${p.name}' 사용자를 지웠어요`);
    if (A.cur && A.cur.id===p.id){ A.cur = null; A.plays = []; store.set(pidKey(), null); openPicker(); }
    route();
  }catch(e){ toast(F.errText(e)); }
}
function openDeleteAccount(){
  const d = openModal();
  const prov = F.providerOf(A.user);
  const err = errBox();
  const ok = h("input",{type:"checkbox"});
  const pw = prov==="email" ? pwField("pw","비밀번호 확인") : null;
  const f = h("form",{class:"login-in",onsubmit:async e=>{ e.preventDefault(); setErr(err);
      if (!ok.checked) return setErr(err,"지워지는 내용을 확인했다는 칸에 표시해 주세요.");
      try{ await busy(f.querySelector("[type=submit]"), async ()=>{
          await F.reauth(pw && pw.value);
          for (const p of A.profiles){ await deletePlays(p.id); await DY.deleteDiary(profRef(p.id)); await fs.deleteDoc(profRef(p.id)); }
          await deleteRequests();
          await fs.deleteDoc(accRef());
          try{ localStorage.removeItem("chaekoreum:"+pidKey()); }catch{}
          await F.removeAuthUser(); });
        resetAccount(); closeModal(); toast("계정을 삭제했어요. 그동안 고마웠어요."); location.hash = ""; route(); }
      catch(x){ setErr(err, x); } }},
    h("div",{class:"acc-h"}, h("h2",null,"계정 삭제"), xBtn()),
    h("p",null, h("b",null, A.user.email), " 계정을 지울까요?"),
    h("ul",{class:"small muted del-list"},
      h("li",null,`사용자 ${A.profiles.length}명 (${A.profiles.map(p=>p.name).join(", ")})`),
      h("li",null,"모든 독서기록, 포인트, 즐겨찾기, 오답노트, 도서 신청"),
      h("li",null,"로그인 계정")),
    pw ? h("label",{class:"small"},"보안을 위해 비밀번호를 한 번 더 넣어 주세요", pw) : h("p",{class:"small muted"},"보안을 위해 구글 로그인을 한 번 더 해요."),
    h("label",{class:"imp small"}, ok, h("span",null,"모두 지워지고 되살릴 수 없다는 것을 알았어요")),
    err,
    h("div",{class:"row acc-foot"}, h("button",{type:"button",class:"btn",onclick:closeModal},"취소"), h("button",{type:"submit",class:"btn danger"},"계정 삭제")));
  d.replaceChildren(f);
}
async function legalView(key){
  show(h("p",{class:"loading"},"불러오는 중…"));
  let doc = null;
  try{ doc = F.READY ? (await loadLegal())[key] : null; }catch{}
  show(h("section",{class:"acc-page"},
    h("div",{class:"hello"}, h("h1",null, doc ? doc.title : key==="terms" ? "서비스 이용약관" : "개인정보 처리방침")),
    doc ? h("div",{class:"acc-card legal-page"}, h("p",{class:"small muted"}, `버전 ${doc.version||1}`), h("div",{class:"legal-body"}, doc.body))
        : h("p",{class:"empty"},"아직 준비 중이에요.")));
}

/* =====================================================================
   독서기록 (#log): 요약 4칸 · 최근 7일 · 문제 풀기 기록 / 오답노트 / 읽은 책
   ===================================================================== */
S.logTab = "books";   // 독서기록은 읽은 책 기록이 먼저
const pct = (a,b) => b ? Math.round(a/b*100) : 0;
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`; };
function logView(){
  if (!profile()) return show(...needLogin("독서기록"));
  const p = profile();
  const byId = Object.fromEntries(S.books.map(b=>[b.id,b]));
  const plays = playLog();
  const nRead = [...readBookIds()].filter(id=>byId[id]).length;
  const right = plays.reduce((s,x)=>s+(x.score||0),0), total = plays.reduce((s,x)=>s+(x.total||0),0);
  const wr = wrongNote(); const nWrong = Object.entries(wr).filter(([id])=>byId[id]).reduce((s,[,ids])=>s+ids.length,0);
  const lv = growth(totalStars(new Set(Object.keys(byId))), solvedCount(), nRead);
  // 최근 7일: 날마다 푼 문제 수
  const days = [...Array(7)].map((_,i)=>{ const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-6+i); return d; });
  const perDay = days.map(d=>plays.filter(x=>dayKey(x.at)===dayKey(d)).reduce((s,x)=>s+(x.total||0),0));
  const maxDay = Math.max(5, ...perDay);
  let streak = 0; { const set = new Set(plays.map(x=>dayKey(x.at))); const d = new Date(); if (!set.has(dayKey(d))) d.setDate(d.getDate()-1); while (set.has(dayKey(d))){ streak++; d.setDate(d.getDate()-1); } }
  const stat = (icon, label, val, unit, sub) => h("div",{class:"ls-card"},
    h("span",{class:"ls-i"}, icon), h("small",null,label), h("b",null, val, h("span",{class:"u"},unit)), h("em",null, sub||" "));
  if (S.logTab==="mine") S.logTab = "plays";
  const head = h("div",{class:"lg-head"}, avatarEl(p,"lg"), h("div",null, h("h1",null, `${p.name}의 독서기록`), h("span",{class:"lv"},growthText(lv))),
    h("button",{type:"button",class:"btn primary lg-add",onclick:()=>DY.openBookForm(null,null,()=>{ S.logTab="books"; logView(); })},"+ 읽은 책 기록하기"));
  // 읽은 책 탭: 퀴즈까지 푼 책 + 직접 기록한 책 (diary.js) — 기록을 처음 한 번 불러온다
  if (S.logTab==="books" && !DY.loaded()){
    DY.ensureLoaded().then(()=>{ if (S.nav==="log" && S.logTab==="books") logView(); })
      .catch(()=>{ if (S.nav==="log" && S.logTab==="books") logView(); });
  }
  const nBooks = DY.count() ?? nRead;
  const tabs = [["books","읽은 책", nBooks],["plays","문제 풀기 기록", plays.length],["wrong","오답노트", nWrong]];
  const booksBody = () => DY.loaded() ? DY.readTab()
    : DY.loadErr() ? h("div",{class:"empty"}, h("p",null,"읽은 책 기록을 불러오지 못했어요. "+DY.loadErr()), h("button",{type:"button",class:"btn",onclick:()=>logView()},"다시 불러오기"))
    : h("p",{class:"loading"},"읽은 책을 불러오는 중…");
  const body = S.logTab==="wrong" ? wrongTab(byId) : S.logTab==="books" ? booksBody() : playsTab(byId);
  show(h("section",{class:"log2"},
    head,
    h("div",{class:"ls-row"},
      stat(ICONS.book, "읽은 책", nBooks, "권", DY.loaded() ? `퀴즈까지 ${nRead}권 · 읽기만 ${Math.max(0,nBooks-nRead)}권` : "문제를 끝까지 푼 책"),
      stat(ICONS.target, "남은 포인트", points().toLocaleString("ko-KR"), "P", `지금까지 모은 ${(ptsState().total).toLocaleString("ko-KR")}P`),
      stat(ICONS.star, "모은 별", totalStars(new Set(Object.keys(byId))), "개", "책마다 마지막에 받은 별"),
      stat(ICONS.pen, "문제 풀기 횟수", plays.length, "회", plays.length ? `푼 문제 ${total}개` : ""),
      stat(ICONS.check, "평균 정답률", total ? pct(right,total) : "–", total ? "%" : "", total ? `${total}문제 중 ${right}개 맞힘` : "")),
    h("div",{class:"lg-week"},
      h("div",{class:"lw-h"}, h("h2",null,"최근 7일"), h("span",{class:"small muted"}, streak ? `${streak}일 연속으로 풀었어요!` : "오늘 문제를 풀면 연속 기록이 시작돼요")),
      h("div",{class:"lw-bars"}, days.map((d,i)=>h("div",{class:"lw-d"+(i===6?" today":"")},
        h("span",{class:"lw-n"}, perDay[i] ? String(perDay[i]) : ""),
        h("div",{class:"lw-bar"}, h("i",{style:`height:${Math.round(perDay[i]/maxDay*100)}%`})),
        h("small",null, i===6 ? "오늘" : "일월화수목금토"[d.getDay()]))))),
    h("div",{class:"lg-tabs",role:"tablist"}, tabs.map(([k,l,n])=>h("button",{type:"button",role:"tab","aria-selected":String(S.logTab===k),onclick:()=>{ S.logTab=k; logView(); }}, l, h("span",{class:"sh-n"},String(n))))),
    body));
}
function playsTab(byId){
  const hs = playLog().slice().reverse();
  if (!hs.length) return h("div",{class:"empty"}, h("p",null,"아직 기록이 없어요. 책을 골라 문제를 풀어 보세요."), h("a",{class:"btn primary",href:"#books"},"책 고르러 가기"));
  const groups = []; let last = "";
  hs.forEach(x=>{ const k = dayKey(x.at); if (k!==last){ groups.push({at:x.at, items:[]}); last = k; } groups[groups.length-1].items.push(x); });
  const fmtD = t => new Date(t).toLocaleDateString("ko-KR",{month:"long",day:"numeric",weekday:"short"});
  const fmtT = t => new Date(t).toLocaleTimeString("ko-KR",{hour:"numeric",minute:"2-digit"});
  return h("div",{class:"lp"}, groups.map(g=>h("section",null, h("h3",{class:"lp-d"}, fmtD(g.at)),
    h("ol",{class:"log-list"}, g.items.map(x=>{ const b = byId[x.bookId]; const r = pct(x.score,x.total);
      return h("li",null, b ? h("a",{href:"#book/"+encodeURIComponent(b.id)}, coverEl(b)) : h("span",{class:"cover"}),
        h("div",{class:"lp-t"}, h("b",null, b ? b.title : (x.title||"내린 책")), h("div",{class:"small muted"}, `${x.label||""} · ${fmtT(x.at)}`),
          h("div",{class:"lp-bar"+(r===100?" full":""),"aria-hidden":"true"}, h("i",{style:`width:${r}%`}))),
        h("div",{class:"lp-r"}, starRow(starsOf(x.score||0, x.total)), h("span",{class:"log-score"+(x.score===x.total?" full":"")}, `${x.score} / ${x.total}`), h("small",null,`${r}%`),
          b ? h("a",{class:"lp-again",href:`#play/${encodeURIComponent(b.id)}/${encodeURIComponent(x.part||"all")}/${x.n||x.total}`},"다시 풀기") : null)); })))));
}
S.wrongOpen = {};
function wrongTab(byId){
  const wr = wrongNote();
  const list = Object.entries(wr).filter(([id,ids])=>byId[id] && ids.length);
  if (!list.length) return h("div",{class:"empty"}, h("p",null,"틀린 문제가 없어요! 문제를 풀다 틀리면 여기에 모이고, 다시 풀어 맞히면 빠져요."));
  return h("div",{class:"wn"}, list.map(([id,ids])=>{ const b = byId[id]; const open = !!S.wrongOpen[id];
    const qbox = h("div",{class:"wn-qs"});
    if (open) loadBook(id).then(bk=>{ const qs = bk.questions.filter(q=>ids.includes(q.id));
      qbox.replaceChildren(...qs.map(q=>h("div",{class:"rv"}, h("div",{class:"small muted"}, chText(bk, q.chapter)), h("div",null,q.question), h("div",{class:"a"},`정답: ${q.choices[q.answer]}`)))); }).catch(()=>{});
    return h("div",{class:"wn-card"+(open?" open":"")},
      h("div",{class:"wn-top"}, h("a",{href:"#book/"+encodeURIComponent(id)}, coverEl(b)),
        h("div",{class:"wn-t"}, h("b",null,b.title), h("span",{class:"small muted"}, `틀린 문제 ${ids.length}개`)),
        h("div",{class:"wn-b"},
          h("button",{type:"button",class:"btn sun sm",onclick:()=>startPlay(id,"all",0,ids)},"오답 다시 풀기"),
          h("button",{type:"button",class:"btn sm","aria-expanded":String(open),onclick:()=>{ S.wrongOpen[id] = !open; logView(); }}, open ? "접기" : "문제 보기"))),
      open ? qbox : null);
  }));
}
/* ---------- 시작: 로그인 상태를 확인한 뒤 화면을 그린다 ---------- */
F.onAuth(async u=>{
  const first = !A.inited;
  if (A.busy) return;
  if (!u){ resetAccount(); A.inited = true; if (first) route(); else route(); return; }
  if (first){ A.inited = true;
    const viaRedirect = await F.googleRedirectResult().catch(()=>null);
    await afterLogin({silent:!viaRedirect}); if (!A.cur) route(); }
});

/* ---------- 기록장(책벌레·학습일지) 연결 ---------- */
DY.initDiary({ h, F, fs, A, show, toast, needLogin, avatarEl, coverEl, openModal, closeModal, xBtn, errBox, setErr, busy, profRef,
  profile, openLogin: ()=>openLogin(), nav: ()=>S.nav, books: ()=>S.books || [], rerender: ()=>logView(),
  // 퀴즈까지 끝까지 푼 책: 처음·마지막 푼 날, 푼 횟수, 최고 정답률, 마지막 별
  quizBooks: ()=>{ const info = {}, st = bookStars();
    playLog().forEach(x=>{ if (!x || !x.bookId) return; const i = info[x.bookId] || (info[x.bookId] = {n:0, best:0, first:Infinity, last:0}); i.n++; i.best = Math.max(i.best, pct(x.score,x.total)); if (x.at){ i.first = Math.min(i.first, x.at); i.last = Math.max(i.last, x.at); } });
    return readBooksByRecent().map(book=>{ const i = info[book.id] || {n:0,best:0,first:0,last:0}; return {book, n:i.n, best:i.best, first:i.first===Infinity?0:i.first, last:i.last, stars:st[book.id]||0}; }); },
  readBooks: ()=>{ const first = {}; playLog().forEach(x=>{ if (x && x.bookId && x.at) first[x.bookId] = Math.min(first[x.bookId]||Infinity, x.at); });
    return readBooksByRecent().map(book=>({book, at: first[book.id] && first[book.id]!==Infinity ? first[book.id] : Date.now()})); } });
