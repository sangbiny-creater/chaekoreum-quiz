"use strict";
const LANGS = {ko:"한글", en:"영어"};
const GRADES = {pre:"예비초", g12:"초1~2", g34:"초3~4", g56:"초5~6"};
const NUMS = ["①","②","③","④"];
const app = document.getElementById("app");

const S = { books:null, loadErr:"", filter:{grade:"all", lang:"all", q:"", sort:"popular"}, bookCache:{}, play:null, sel:null };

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
const bestKey = (bookId, part) => `best:${bookId}:${part}`;

/* ---------- 프로필과 독서 기록 (지금은 이 기기의 브라우저에만 저장) ---------- */
const AVATARS = [1,2,3,4,5,6,7,8,9,10,11,12];
const profile = () => store.get("profile");
function playLog(){ const h = store.get("history"); return Array.isArray(h) ? h : []; }
// 문제를 끝까지 푼 책 = 읽은 책
function readBookIds(){
  const ids = new Set(playLog().map(x=>x.bookId));
  try{ for (let i=0;i<localStorage.length;i++){ const k=localStorage.key(i)||""; const m=k.match(/^chaekoreum:best:([^:]+):/); if (m) ids.add(m[1]); } }catch{}
  return ids;
}
// 포인트: 맞힌 문제 1개당 1P, 다 맞히면 5P 더
// 포인트: 처음으로 맞힌 문제마다 1P. 같은 문제를 다시 맞혀도 더하지 않는다
function solved(){ const v = store.get("solved"); return v && typeof v==="object" ? v : {}; }
const points = () => Object.values(solved()).reduce((s,ids)=>s + (Array.isArray(ids)?ids.length:0), 0);
const LEVELS = [[0,"새싹 독서가"],[2,"떡잎 독서가"],[4,"줄기 독서가"],[7,"꽃봉오리 독서가"],[10,"독서왕"],[15,"책나무"]];
function level(n){ let lv=1, name=LEVELS[0][1]; LEVELS.forEach(([min,t],i)=>{ if (n>=min){ lv=i+1; name=t; } }); return {lv, name}; }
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
/* ---------- 즐겨찾기 (이 기기에 저장: [{id, at}], 나중에 넣은 책이 앞) ---------- */
function favList(){ const v = store.get("fav"); return Array.isArray(v) ? v.filter(x=>x && x.id) : []; }
const isFav = id => favList().some(x=>x.id===id);
function toggleFav(id){
  const list = favList(); const on = !list.some(x=>x.id===id);
  store.set("fav", on ? [{id, at:Date.now()}, ...list] : list.filter(x=>x.id!==id));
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
    btn.replaceChildren(safeImg(on ? "img/fav-on.png?v=2" : "img/fav-add.png?v=2", {class:"fav-img","aria-hidden":"true"}), on ? FAV_SVG.on : FAV_SVG.add); };
  btn.addEventListener("click", e=>{ e.preventDefault(); e.stopPropagation();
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
function show(...nodes){ app.replaceChildren(...nodes); }
// 아이콘 (단순한 선 그림)
const svg = (d, extra) => { const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra||""}>${d}</svg>`; return t.content.firstChild; };
const ICONS = {
  get search(){ return svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'); },
  get book(){ return svg('<path d="M2 5.5C4.5 4 8 4 12 6c4-2 7.5-2 10-.5V19c-2.5-1.5-6-1.5-10 .5-4-2-7.5-2-10-.5z"/><path d="M12 6v13.5"/>'); },
  get target(){ return svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M15 9l5-5M17 4h3v3"/>'); },
  get user(){ return svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'); },
};

async function loadBooks(){
  try{ const r = await fetch("data/books.json", {cache:"no-cache"}); if (!r.ok) throw 0; S.books = (await r.json()).books || []; }
  catch{ S.loadErr = "책 목록을 불러오지 못했어요. 잠시 후 다시 열어 주세요."; S.books = []; }
}
async function loadBook(id){
  if (S.bookCache[id]) return S.bookCache[id];
  const r = await fetch(`data/books/${encodeURIComponent(id)}.json`, {cache:"no-cache"});
  if (!r.ok) throw new Error("not found");
  return (S.bookCache[id] = await r.json());
}

/* ---------- 라우팅 ---------- */
// #(홈) · #books · #shelf · #log · #book/<id> · #play/<id>/<all|장번호,…>/<문제 수>
async function route(){
  const raw = location.hash.replace(/^#\/?/,"");
  const [path, query] = raw.split("?");
  const parts = path.split("/").map(decodeURIComponent);
  const qs = new URLSearchParams(query||"");
  if (S.books == null) await loadBooks();
  window.scrollTo(0,0);
  const nav = parts[0]==="books"||parts[0]==="book" ? "books" : parts[0]==="shelf" ? "shelf" : parts[0]==="log" ? "log" : parts[0]==="play" ? "" : "home";
  renderHeader(nav);
  document.body.classList.toggle("is-home", nav==="home");
  if (parts[0]==="book" && parts[1]) return bookView(parts[1]);
  if (parts[0]==="play" && parts[1]) return startPlay(parts[1], parts[2]||"all", parseInt(parts[3],10)||0);
  if (parts[0]==="books"){ if (qs.has("q")) S.filter.q = qs.get("q"); if (qs.has("sort")) S.filter.sort = qs.get("sort"); return listView(); }
  if (parts[0]==="shelf") return shelfView();
  if (parts[0]==="log") return logView();
  landingView();
}

/* ---------- 머리글: 로고 · 메뉴 · 로그인/프로필 ---------- */
function renderHeader(active){
  const p = profile();
  const nav = [["home","홈","#"],["books","도서목록","#books"],["shelf","내 책장","#shelf"],["log","독서기록","#log"]];
  document.getElementById("topNav").replaceChildren(...nav.map(([k,l,href])=>
    h("a",{href, class:"nav-a", "aria-current":active===k?"page":null}, l)));
  document.getElementById("topUser").replaceChildren(p
    ? h("button",{class:"me",type:"button","aria-label":`${p.name} 프로필`,onclick:openLogin}, avatarEl(p,"sm"))
    : h("button",{class:"btn primary sm",type:"button",onclick:openLogin},"로그인"));
}
// 로그인: 지금은 이름과 캐릭터만 이 기기에 저장한다 (계정 로그인은 다음 단계)
function openLogin(){
  const p = profile() || {name:"", avatar:1};
  let pick = p.avatar || 1;
  const dlg = h("dialog",{class:"login"});
  const input = h("input",{type:"text",class:"field",maxlength:"12",placeholder:"이름 (예: 최상빈)",value:p.name||""});
  const grid = h("div",{class:"avs",role:"radiogroup","aria-label":"캐릭터"});
  const drawAv = () => grid.replaceChildren(...AVATARS.map(n=>h("button",{type:"button",class:"av-pick",role:"radio","aria-checked":String(pick===n),
    onclick:()=>{ pick=n; drawAv(); }}, avatarEl({name:input.value||"?",avatar:n}))));
  drawAv();
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.append(h("form",{method:"dialog",class:"login-in",onsubmit:e=>{ e.preventDefault();
      const name = input.value.trim(); if (!name){ input.focus(); return; }
      store.set("profile",{name, avatar:pick}); close(); route(); }},
    h("h2",null, profile() ? "내 프로필" : "로그인"),
    h("p",{class:"small muted"},"이름과 캐릭터를 정하면 읽은 책과 포인트를 모아 볼 수 있어요. 지금은 이 기기에만 저장돼요."),
    h("label",{class:"small"},"이름", input),
    h("div",{class:"small",style:"margin-top:10px"},"캐릭터"), grid,
    h("div",{class:"row",style:"margin-top:16px;justify-content:flex-end"},
      profile() ? h("button",{type:"button",class:"btn sm",onclick:()=>{ if (confirm("로그아웃할까요? 이 기기의 기록은 그대로 남아요.")){ try{localStorage.removeItem("chaekoreum:profile");}catch{} close(); route(); } }},"로그아웃") : null,
      h("button",{type:"button",class:"btn sm",onclick:close},"취소"),
      h("button",{type:"submit",class:"btn primary sm"},"확인"))));
  document.body.append(dlg); dlg.showModal(); input.focus();
}

/* ---------- 첫 화면 (홈) ---------- */
const HEROES = ["img/hero-1.webp","img/hero-2.webp","img/hero-3.webp"];
let heroTimer = null;
function landingView(){
  const p = profile();
  const read = readBookIds();
  const nRead = [...read].filter(id=>S.books.some(b=>b.id===id)).length;
  const lv = level(nRead);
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
      ? [h("div",{class:"me-top"}, avatarEl(p,"lg"), h("div",null, h("b",{class:"me-name"},p.name), h("span",{class:"lv"},`Lv.${lv.lv} ${lv.name}`))),
         h("div",{class:"me-stats"},
           h("div",null, h("span",{class:"si"},ICONS.book), h("div",null, h("small",null,"읽은 책"), h("b",null,`${nRead}권`))),
           h("div",null, h("span",{class:"si"},ICONS.target), h("div",null, h("small",null,"포인트"), h("b",null,`${points()}P`))))]
      : [h("div",{class:"me-top"}, h("span",{class:"avatar lg guest"}, ICONS.user), h("div",null, h("b",{class:"me-name"},"반가워요!"), h("span",{class:"small muted"},"로그인하고 기록을 모아 보세요"))),
         h("button",{class:"btn primary",type:"button",style:"width:100%;margin-top:14px",onclick:openLogin},"로그인")]));
  clearInterval(heroTimer);
  let cur = start;
  heroTimer = setInterval(()=>{ if (!document.body.contains(hero)) return clearInterval(heroTimer);
    layers[cur].classList.remove("on"); cur=(cur+1)%layers.length; layers[cur].classList.add("on"); }, 9000);

  const books = S.books;
  const shelfRow = (icon, title, sort, list, empty) => h("section",{class:"shelf-row"},
    h("div",{class:"sr-h"}, safeImg(`img/icon-${sort}.png`, {class:"sr-i","aria-hidden":"true"}), h("h2",null,title),
      h("a",{class:"more",href:"#books?sort="+sort},"더보기 ", h("span",{"aria-hidden":"true"},"›"))),
    list.length ? h("div",{class:"sr-list"}, list.slice(0,10).map(b=>h("a",{class:"sr-card",href:"#book/"+encodeURIComponent(b.id)},
      coverEl(b,{fav:true}), h("div",{class:"t"}, b.title))))
      : h("p",{class:"small muted"}, empty));
  show(hero,
    h("div",{class:"rows"},
      shelfRow(null, "인기 도서", "popular", sortBooks(books,"popular"), "아직 책이 없어요."),
      shelfRow(null, "신규 도서", "new", sortBooks(books,"new"), "아직 책이 없어요."),
      shelfRow(null, "추천 도서", "pick", sortBooks(books,"pick"), "추천할 책이 없어요.")));
}
// 인기: 많이 푼 순, 같으면 나중에 올린 책 먼저 (푼 횟수는 지금은 이 기기 기록 — 전체 이용 통계는 서버가 생기면 바꾼다)
// 최신: 나중에 올린 순 · 제목: 가나다 → ABC · 추천: 아이 학년에 맞고 아직 안 푼 책을 날마다 섞어서
const newer = (a,b) => (b.createdAt||b.updatedAt||0)-(a.createdAt||a.updatedAt||0);
const isHangul = t => /^[\s\p{P}]*[\u3131-\u318E\uAC00-\uD7A3]/u.test(t||"");
const byTitle = (a,b) => (isHangul(b.title)-isHangul(a.title)) || String(a.title).localeCompare(String(b.title), isHangul(a.title)?"ko":"en", {sensitivity:"base", numeric:true});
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
    const grades = {}; books.filter(b=>read.has(b.id)).forEach(b=>grades[b.grade]=(grades[b.grade]||0)+1);
    const myGrade = Object.entries(grades).sort((a,b)=>b[1]-a[1])[0]?.[0];
    const day = Math.floor(Date.now()/864e5);
    const seed = id => { let x=day; for (const c of id) x=(x*31+c.charCodeAt(0))%100003; return x; };
    return list.filter(b=>!read.has(b.id)).sort((a,b)=>((b.grade===myGrade)-(a.grade===myGrade)) || seed(a.id)-seed(b.id));
  }
  return list;
}
window.addEventListener("hashchange", route);
// 주소가 지금과 같으면 hashchange가 일어나지 않으므로 직접 다시 연다 (예: 같은 설정으로 다시 풀기)
document.addEventListener("click", e=>{
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (a && a.getAttribute("href")===location.hash){ e.preventDefault(); route(); }
});

/* ---------- 도서목록 ---------- */
const SORTS = {popular:"인기순", new:"최신순", title:"제목순"};
const GRADE_OPTS = {all:"전학년", ...GRADES};
const LANG_OPTS = {all:"전체 언어", ...LANGS};
function listView(){ return homeView(); }
const flatText = s => String(s||"").toLowerCase().replace(/[\s·.,:'’!?~-]+/g,"");
function filteredBooks(){
  const f = S.filter;
  let list = S.books.filter(b=>(f.grade==="all"||b.grade===f.grade)&&(f.lang==="all"||b.lang===f.lang));
  list = sortBooks(list, f.sort in SORTS || f.sort==="pick" ? f.sort : "popular");
  const q = flatText(f.q);
  if (q) list = list.filter(b=>[b.title,b.author,b.publisher].some(x=>flatText(x).includes(q)));
  return list;
}
function bookGrid(){
  const list = filteredBooks();
  if (S.loadErr) return h("p",{class:"empty"},S.loadErr);
  if (!list.length) return h("p",{class:"empty"}, S.books.length ? "조건에 맞는 책이 없어요. 학년이나 언어를 바꿔 보세요." : "아직 준비된 책이 없어요.");
  return h("div",{class:"bl-grid"}, list.map(b=>h("a",{class:"bl-card",href:"#book/"+encodeURIComponent(b.id)},
    coverEl(b,{fav:true}), h("div",{class:"t"},b.title), h("div",{class:"a"},b.author),
    h("div",{class:"tags"}, h("span",{class:"tag acc"},GRADES[b.grade]||""), h("span",{class:"tag"},`${b.count}문제`)))));
}
// 펼침 메뉴 (전학년 ⌄ · 전체 언어 ⌄)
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
// 설정 버튼: 학년·언어를 버튼으로 골라 한꺼번에 적용
function openListSettings(){
  const draft = {grade:S.filter.grade, lang:S.filter.lang};
  const dlg = h("dialog",{class:"settings list-set"});
  const close = () => { dlg.close(); dlg.remove(); };
  const group = (key, opts) => h("div",{class:"pills"}, Object.entries(opts).map(([v,l])=>
    h("button",{type:"button",class:"pill","aria-pressed":String(draft[key]===v), onclick:()=>{ draft[key]=v; draw(); }}, l)));
  const draw = () => dlg.replaceChildren(h("form",{method:"dialog",class:"set-in",onsubmit:e=>{ e.preventDefault();
      S.filter.grade = draft.grade; S.filter.lang = draft.lang; close(); homeView(); }},
    h("div",{class:"set-h"}, h("h2",null, iconImg("settings"), "목록 설정"), h("button",{type:"button",class:"x",onclick:close,"aria-label":"닫기"},"✕")),
    h("h3",null, iconImg("grade"), "학년"), group("grade", GRADE_OPTS),
    h("h3",null, iconImg("lang"), "언어"), group("lang", LANG_OPTS),
    h("div",{class:"set-btns"},
      h("button",{type:"button",class:"btn",onclick:close},"취소"),
      h("button",{type:"submit",class:"btn primary"},"적용하기"))));
  draw();
  document.body.append(dlg); dlg.showModal();
  dlg.addEventListener("click", e=>{ if (e.target===dlg) close(); });
}
function homeView(){
  const f = S.filter;
  // 검색창은 홈 화면 검색창과 같은 모양. 글자를 칠 때마다 바로 걸러 준다
  const input = h("input",{name:"q",type:"search",placeholder:"책 제목이나 지은이로 찾기","aria-label":"책 검색",value:f.q,
    oninput:e=>{ f.q=e.target.value; grid.replaceWith(grid=bookGrid()); }});
  const search = h("form",{class:"hero-search bl-search",role:"search",onsubmit:e=>{ e.preventDefault(); f.q=input.value; grid.replaceWith(grid=bookGrid()); input.blur(); }},
    h("span",{class:"i","aria-hidden":"true"}, ICONS.search), input,
    h("button",{type:"submit",class:"go-btn","aria-label":"검색"}, ICONS.search));
  const sorts = h("div",{class:"bl-sorts",role:"group","aria-label":"정렬"}, Object.entries(SORTS).map(([v,l])=>
    h("button",{type:"button",class:"sort-pill","aria-pressed":String(f.sort===v), onclick:()=>{ f.sort=v; homeView(); }}, l)));
  const tools = h("div",{class:"bl-tools"},
    dropdown("grade", GRADE_OPTS), dropdown("lang", LANG_OPTS),
    h("button",{type:"button",class:"bl-gear",onclick:openListSettings,"aria-label":"목록 설정"},
      iconImg("settings","gear-img"), h("span",{class:"gear-fallback","aria-hidden":"true"},"⚙")));
  let grid = bookGrid();
  show(h("section",{class:"booklist"}, search, h("div",{class:"bl-bar"}, sorts, tools), grid));
}

/* ---------- 내 책장: 문제를 푼 책 ---------- */
function needLogin(title){
  return [h("section",{class:"hello"}, h("h1",null,title)),
    h("div",{class:"empty"}, h("p",null,"로그인하면 읽은 책과 기록을 모아 볼 수 있어요."), h("button",{class:"btn primary",type:"button",onclick:openLogin},"로그인"))];
}
// 문제를 끝까지 푼 책을 마지막으로 푼 순서대로 (예전 기록만 있는 책은 뒤에)
function readBooksByRecent(){
  const last = {}; playLog().forEach(x=>{ if (x && x.bookId) last[x.bookId] = Math.max(last[x.bookId]||0, x.at||0); });
  const read = readBookIds();
  return S.books.filter(b=>read.has(b.id)).sort((a,b)=>(last[b.id]||0)-(last[a.id]||0));
}
S.shelfOpen = {fav:false, read:false};
function shelfSection(key, icon, title, list, empty){
  const open = S.shelfOpen[key], more = list.length > 6;
  return h("section",{class:"shelf-sec"+(open?" open":"")},
    h("div",{class:"sr-h"}, safeImg(`img/icon-${icon}.png`, {class:"sr-i","aria-hidden":"true"}),
      h("h2",null, title, h("span",{class:"sh-n"}, String(list.length))),
      more ? h("button",{type:"button",class:"sh-toggle","aria-expanded":String(open),"aria-label":open?`${title} 접기`:`${title} 모두 보기`,
        onclick:()=>{ S.shelfOpen[key] = !open; shelfView(); }}, h("span",{class:"chev","aria-hidden":"true"})) : null),
    list.length ? h("div",{class:"bl-grid"}, (open ? list : list.slice(0,6)).map(b=>h("a",{class:"bl-card",href:"#book/"+encodeURIComponent(b.id)},
      coverEl(b,{fav:true}), h("div",{class:"t"},b.title), h("div",{class:"a"},b.author),
      h("div",{class:"tags"}, h("span",{class:"tag acc"},GRADES[b.grade]||""), h("span",{class:"tag"},`${b.count}문제`)))))
    : h("div",{class:"sh-empty"}, empty));
}
function shelfView(){
  if (!profile()) return show(h("section",{class:"booklist"}, ...needLogin("내 책장")));
  const byId = Object.fromEntries(S.books.map(b=>[b.id,b]));
  const favs = favList().map(x=>byId[x.id]).filter(Boolean);
  show(h("section",{class:"booklist shelf"},
    shelfSection("fav","fav","즐겨찾기", favs, [h("p",null,"책 표지 오른쪽 위의 ⊕ 버튼을 누르면 여기에 모여요."), h("a",{class:"btn primary",href:"#books"},"책 둘러보기")]),
    shelfSection("read","read","읽은 책", readBooksByRecent(), [h("p",null,"문제를 끝까지 푼 책이 여기에 모여요."), h("a",{class:"btn primary",href:"#books"},"책 고르러 가기")])));
}
/* ---------- 독서기록: 푼 기록 ---------- */
function logView(){
  if (!profile()) return show(...needLogin("독서기록"));
  const hs = playLog().slice().reverse();
  const byId = Object.fromEntries(S.books.map(b=>[b.id,b]));
  const nRead = [...readBookIds()].filter(id=>byId[id]).length;
  const fmt = t => new Date(t).toLocaleDateString("ko-KR",{month:"long",day:"numeric",weekday:"short"});
  show(h("section",{class:"hello"}, h("h1",null,"독서기록")),
    h("div",{class:"log-sum"},
      h("div",null, h("small",null,"읽은 책"), h("b",null,`${nRead}권`)),
      h("div",null, h("small",null,"푼 횟수"), h("b",null,`${hs.length}번`)),
      h("div",null, h("small",null,"포인트"), h("b",null,`${points()}P`))),
    hs.length ? h("ol",{class:"log-list"}, hs.map(x=>{ const b = byId[x.bookId];
      return h("li",null, b ? h("a",{href:"#book/"+encodeURIComponent(b.id)}, coverEl(b)) : h("span",{class:"cover"}),
        h("div",null, h("b",null, b ? b.title : "내린 책"), h("div",{class:"small muted"}, `${fmt(x.at)} · ${x.label||""}`)),
        h("span",{class:"log-score"+(x.score===x.total?" full":"")}, `${x.score} / ${x.total}`)); }))
    : h("p",{class:"empty"}, "아직 기록이 없어요. 책을 골라 문제를 풀어 보세요.", h("br"), h("a",{class:"btn primary",href:"#books",style:"margin-top:12px"},"책 고르러 가기")));
}

/* ---------- 책 화면: 챕터와 문제 수 고르기 ---------- */
const COUNT_STEPS = [5, 10, 15, 20];
const partKey = (b, chs) => chs.length===b.chapters.length ? "all" : chs.slice().sort((x,y)=>x-y).join(",");
function partChapters(b, part){
  if (part==="all") return b.chapters.map(c=>c.no);
  return String(part).split(",").map(Number).filter(n=>b.chapters.some(c=>c.no===n));
}
// 같은 책·같은 챕터 조합에서 가장 좋은 기록 (문제 수가 달라도 맞힌 비율이 가장 높은 것)
// 그 범위를 가장 최근에 끝까지 푼 결과 (틀린 문제 다시 풀기는 제외)
const lastKey = (bookId, part) => `last:${bookId}:${part}`;
function bestOf(bookId, part){
  const r = store.get(lastKey(bookId, part)) || store.get(bestKey(bookId, part));
  return r && r.total ? r : null;
}
const LEVEL_NAMES = {pre:"예비 초등", g12:"초등 저학년 (1~2학년)", g34:"초등 중학년 (3~4학년)", g56:"초등 고학년 (5~6학년)"};
const COUNT_OPTS = [5, 10, 20];
// 아이콘 그림 (GPT로 만든 그림이 img/ 에 있으면 쓰고, 없으면 글자만)
function safeImg(src, attrs){ const im = h("img", {alt:"", ...attrs}); im.addEventListener("error", ()=>im.remove()); im.src = src; return im; }
const iconImg = (name, cls) => safeImg(`img/ic-${name}.png`, {class:"ico "+(cls||""), "aria-hidden":"true"});
function selSummary(b, sel){
  const chs = b.chapters.filter(c=>sel.chs.has(c.no));
  const pool = b.questions.filter(q=>sel.chs.has(q.chapter)).length;
  const n = Math.min(sel.want, pool);
  const range = chs.length===b.chapters.length ? "전체" : chs.length===1 ? `${chs[0].no}장` : chs.map(c=>c.no+"장").join("·");
  return {chs:chs.map(c=>c.no), pool, n, range};
}
async function bookView(id){
  show(h("p",{class:"loading"},"불러오는 중…"));
  let b; try{ b = await loadBook(id); }catch{ return show(h("p",{class:"empty"},"이 책을 찾을 수 없어요."), h("p",{class:"empty"},h("a",{href:"#books"},"도서목록으로"))); }
  if (!S.sel || S.sel.bookId!==b.id) S.sel = {bookId:b.id, chs:new Set(b.chapters.map(c=>c.no)), want:10};
  renderBook(b);
}
/* ---------- 01 도서 상세 ---------- */
const chTitle = c => String(c.title||"").replace(/^\s*\d+\s*장[.:\s]*/,"");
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
          h("dt",null, iconImg("level"), "읽기 수준"), h("dd",null, h("span",{class:"lvchip"}, LEVEL_NAMES[b.grade]||GRADES[b.grade]||""))),
        h("div",{class:"bd-play"},
          h("a",{class:"btn primary big",href:`#play/${encodeURIComponent(b.id)}/${encodeURIComponent(part)}/${sm.n}`}, "▶ 문제 풀기"),
          h("div",{class:"bd-set"},
            h("span",null, `${sm.range} ${sm.n}문제`, best ? h("b",null,` 최근 ${best.score}/${best.total}`) : null),
            h("button",{class:"gear",type:"button","aria-label":"문제 설정 바꾸기",title:"문제 설정",onclick:()=>openSettings(b)},
              iconImg("settings","gear-img"), h("span",{class:"gear-fallback","aria-hidden":"true"},"⚙")))))));
}
/* ---------- 02 문제 설정 ---------- */
function openSettings(b){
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
      h("div",{class:"set-h"}, h("h2",null, iconImg("settings"), "문제 설정"), h("button",{type:"button",class:"x",onclick:close,"aria-label":"닫기"},"✕")),
      h("h3",null, iconImg("count"), "문제 개수"),
      pool ? h("div",{class:"pills"}, opts.map(n=>h("button",{type:"button",class:"pill","aria-pressed":String(cur===n || (n===pool && draft.want>=pool)),
        onclick:()=>{ draft.want = n===pool ? Infinity : n; draw(); }}, n===pool && !COUNT_OPTS.includes(n) ? `모두 ${n}문제` : `${n}문제`)))
        : h("p",{class:"small muted"},"출제 범위를 먼저 골라 주세요."),
      h("h3",null, iconImg("range"), "출제 범위 ", h("small",null,"(장 선택 · 여러 개 가능)")),
      h("div",{class:"range"},
        h("button",{type:"button",class:"pill all-pill","aria-pressed":String(allOn),onclick:()=>{ draft.chs = allOn ? new Set() : new Set(b.chapters.map(c=>c.no)); draw(); }},`전체 (${b.count}문제)`),
        h("div",{class:"ch-pills"}, b.chapters.map(c=>h("button",{type:"button",class:"pill ch-pill","aria-pressed":String(!allOn && draft.chs.has(c.no)),
          onclick:()=>{ if (allOn) draft.chs = new Set([c.no]); else if (draft.chs.has(c.no)) draft.chs.delete(c.no); else draft.chs.add(c.no); draw(); }},
          h("b",null,`${c.no}장`), h("span",null, chTitle(c)), h("small",null,`${c.count}문제`))))),
      h("p",{class:"small muted set-sum"}, draft.chs.size ? `${allOn?"전체":[...draft.chs].sort((a,b)=>a-b).map(n=>n+"장").join(", ")}에서 ${Math.min(draft.want,pool)}문제를 내요` : "장을 하나 이상 골라 주세요"),
      h("div",{class:"set-btns"},
        h("button",{type:"button",class:"btn",onclick:close},"취소"),
        h("button",{type:"submit",class:"btn primary",disabled:!draft.chs.size},"적용하기"))));
  };
  draw();
  document.body.append(dlg); dlg.showModal();
  dlg.addEventListener("click", e=>{ if (e.target===dlg) close(); });
}
/* ---------- 문제 고르기 ---------- */
// 고른 챕터의 문제 가운데 n개를 무작위로 뽑는다. 어려운 문제(d=3)는 4분의 1이 되도록 맞추고, 이야기 순서대로 낸다.
function drawQuestions(pool, n){
  if (n >= pool.length) return pool.slice();
  const hard = shuffle(pool.filter(q=>q.d===3)), rest = shuffle(pool.filter(q=>q.d!==3));
  let nh = Math.min(hard.length, Math.round(n/4));
  if (rest.length < n-nh) nh = Math.min(hard.length, n-rest.length);
  const picked = new Set([...hard.slice(0,nh), ...rest.slice(0,n-nh)]);
  return pool.filter(q=>picked.has(q));
}

/* ---------- 문제 풀기 ---------- */
async function startPlay(id, part, n, onlyIds){
  let b; try{ b = await loadBook(id); }catch{ return show(h("p",{class:"empty"},"이 책을 찾을 수 없어요.")); }
  const chs = partChapters(b, part);
  const pool = b.questions.filter(q=>chs.includes(q.chapter));
  if (!pool.length) return bookView(id);
  const count = Math.max(1, Math.min(n || pool.length, pool.length));
  const qs = onlyIds ? pool.filter(q=>onlyIds.includes(q.id)) : drawQuestions(pool, count);
  if (!qs.length) return bookView(id);
  const key = partKey(b, chs);
  const label = key==="all" ? "전체" : chs.length===1 ? `${chs[0]}장 ${(b.chapters.find(c=>c.no===chs[0])||{}).title||""}` : chs.length<=4 ? chs.map(n=>n+"장").join("·") : `${chs.length}개 장`;
  S.sel = {bookId:b.id, chs:new Set(chs), want:(S.sel&&S.sel.bookId===b.id&&S.sel.want)||count};
  S.play = {
    book:b, part:key, n:count, label, retry: !!onlyIds,
    list: qs.map(q=>({...q, order:shuffle([0,1,2,3])})),
    i:0, answers:qs.map(()=>null), right:0, wrong:[],
  };
  playView();
}
function playView(){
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
  p.right = 0; p.wrong = [];
  p.list.forEach((q,i)=>{ if (p.answers[i]===q.answer) p.right++; else p.wrong.push(q); });
}
document.addEventListener("keydown", e=>{
  const p = S.play; if (!p || !location.hash.startsWith("#play/") || document.querySelector("dialog[open]")) return;
  if (/^[1-4]$/.test(e.key)) pick(p.list[p.i].order[Number(e.key)-1]);
  else if (e.key==="Enter" || e.key==="ArrowRight") move(1);
  else if (e.key==="ArrowLeft") move(-1);
});

function resultView(){
  const p = S.play, total = p.list.length, score = p.right;
  const ratio = score/total;
  const stars = ratio >= .9 ? 3 : ratio >= .7 ? 2 : ratio >= .4 ? 1 : 0;
  if (!p.retry){
    if (!p.saved) store.set(lastKey(p.book.id, p.part), {score, total, at:Date.now()});
    if (!p.saved){ p.saved = true; const hs = playLog(); hs.push({bookId:p.book.id, part:p.part, label:p.label, score, total, at:Date.now()}); store.set("history", hs.slice(-500)); }
  }
  // 맞힌 문제 기록 (틀린 문제 다시 풀기에서 맞힌 것도 처음 맞힌 것이면 포인트)
  if (!p.pointed){
    p.pointed = true;
    const sv = solved(), have = new Set(sv[p.book.id]||[]); const before = have.size;
    p.list.forEach((q,i)=>{ if (p.answers[i]===q.answer) have.add(q.id); });
    sv[p.book.id] = [...have]; store.set("solved", sv);
    p.gained = have.size - before;
  }
  const msg = ratio===1 ? "모두 맞혔어요! 생각이 쑥쑥 자랐어요!" : ratio>=.7 ? "아주 잘했어요! 조금만 더 하면 모두 맞힐 수 있어요." : ratio>=.4 ? "좋아요! 틀린 부분을 다시 읽고 도전해 봐요." : "책을 한 번 더 읽고 다시 도전해 볼까요?";
  const bookHref = `#book/${encodeURIComponent(p.book.id)}`;
  show(h("div",{class:"result"},
    h("div",{class:"muted small"}, `${p.book.title} · ${p.label}${p.retry?" (틀린 문제)":""}`),
    h("div",{class:"stars","aria-label":`별 ${stars}개`}, [0,1,2].map(i=>h("span",{class:i<stars?"":"off"},"★"))),
    h("div",{class:"score"}, score, h("small",null,` / ${total}`)),
    h("p",{class:"msg"}, msg),
    profile() ? h("p",{class:"small muted",style:"margin:-10px 0 18px"}, p.gained ? `처음 맞힌 문제 ${p.gained}개 · +${p.gained}P` : "새로 맞힌 문제가 없어서 포인트는 그대로예요") : null,
    h("div",{class:"row"},
      p.wrong.length ? h("button",{class:"btn sun",type:"button",onclick:()=>startPlay(p.book.id, p.part, p.n, p.wrong.map(q=>q.id))},`틀린 문제 다시 풀기 (${p.wrong.length})`) : null,
      h("button",{class:"btn",type:"button",onclick:()=>startPlay(p.book.id, p.part, p.n)},"새 문제로 다시"),
      h("a",{class:"btn primary",href:bookHref},"설정 바꾸기")),
    p.wrong.length ? h("div",{class:"review"}, h("h2",null,"틀린 문제 살펴보기"),
      p.wrong.map(q=>h("div",{class:"rv"}, h("div",null,q.question), h("div",{class:"a"},`정답: ${q.choices[q.answer]}`)))) : null));
}

route();
