"use strict";
const LANGS = {ko:"한글", en:"영어"};
const GRADES = {pre:"예비초", g12:"초1~2", g34:"초3~4", g56:"초5~6"};
const NUMS = ["①","②","③","④"];
const app = document.getElementById("app");

const S = { books:null, loadErr:"", filter:{grade:"all", lang:"all", q:"", sort:"title"}, bookCache:{}, play:null, sel:null };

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
const AVATARS = [1,2,3,4];
const profile = () => store.get("profile");
function history(){ const h = store.get("history"); return Array.isArray(h) ? h : []; }
// 문제를 끝까지 푼 책 = 읽은 책
function readBookIds(){
  const ids = new Set(history().map(x=>x.bookId));
  try{ for (let i=0;i<localStorage.length;i++){ const k=localStorage.key(i)||""; const m=k.match(/^chaekoreum:best:([^:]+):/); if (m) ids.add(m[1]); } }catch{}
  return ids;
}
// 포인트: 맞힌 문제 1개당 1P, 다 맞히면 5P 더
const points = () => history().reduce((s,x)=>s + x.score + (x.score===x.total ? 5 : 0), 0);
const LEVELS = [[0,"새싹 독서가"],[2,"떡잎 독서가"],[4,"줄기 독서가"],[7,"꽃봉오리 독서가"],[10,"독서왕"],[15,"책나무"]];
function level(n){ let lv=1, name=LEVELS[0][1]; LEVELS.forEach(([min,t],i)=>{ if (n>=min){ lv=i+1; name=t; } }); return {lv, name}; }
function avatarEl(p, cls){
  const n = (p && p.avatar) || 1;
  const el = h("span",{class:"avatar "+(cls||"")}, h("span",{class:"ini"}, ((p&&p.name)||"?").slice(0,1)));
  const img = h("img",{src:`img/avatar-${n}.png`, alt:"", onerror:e=>e.target.remove()});
  el.prepend(img);
  return el;
}
function shuffle(a){ a=a.slice(); for (let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function coverEl(b){ return h("div",{class:"cover"}, b.cover ? h("img",{src:b.cover, alt:b.title+" 표지", loading:"lazy"}) : h("span",null,b.title)); }
function show(...nodes){ app.replaceChildren(...nodes); }
// 아이콘 (단순한 선 그림)
const svg = (d, extra) => { const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra||""}>${d}</svg>`; return t.content.firstChild; };
const ICONS = {
  get search(){ return svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'); },
  get book(){ return svg('<path d="M2 5.5C4.5 4 8 4 12 6c4-2 7.5-2 10-.5V19c-2.5-1.5-6-1.5-10 .5-4-2-7.5-2-10-.5z"/><path d="M12 6v13.5"/>'); },
  get target(){ return svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M15 9l5-5M17 4h3v3"/>'); },
  get user(){ return svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'); },
  get fire(){ return svg('<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 1.5-5 3-6 0 2 1 3.5 2.5 3.5C11.5 9 11 5 12 2z" fill="currentColor" stroke="none"/>'); },
  get sparkle(){ return svg('<path d="M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7z" fill="currentColor" stroke="none"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" fill="currentColor" stroke="none"/>'); },
  get thumb(){ return svg('<path d="M7 10v11H3V10z" fill="currentColor"/><path d="M7 10l4-8c1.7 0 3 1.3 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.1 21H7" fill="currentColor"/>'); },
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
    h("div",{class:"sr-h"}, h("span",{class:"sr-i "+sort,"aria-hidden":"true"}, icon), h("h2",null,title),
      h("a",{class:"more",href:"#books?sort="+sort},"더보기 ", h("span",{"aria-hidden":"true"},"›"))),
    list.length ? h("div",{class:"sr-list"}, list.slice(0,10).map(b=>h("a",{class:"sr-card",href:"#book/"+encodeURIComponent(b.id)},
      coverEl(b), h("div",{class:"t"}, b.title))))
      : h("p",{class:"small muted"}, empty));
  show(hero,
    h("div",{class:"rows"},
      shelfRow(ICONS.fire, "인기 도서", "popular", sortBooks(books,"popular"), "아직 책이 없어요."),
      shelfRow(ICONS.sparkle, "신규 도서", "new", sortBooks(books,"new"), "아직 책이 없어요."),
      shelfRow(ICONS.thumb, "추천 도서", "pick", sortBooks(books,"pick"), "추천할 책이 없어요.")));
}
// 인기: 이 기기에서 많이 푼 순 → 문제 수 많은 순 (전체 이용 통계는 서버가 생기면 바꾼다)
// 신규: 등록한 순서 최신순 · 추천: 아이 학년에 맞고 아직 안 푼 책을 날마다 섞어서
function sortBooks(books, sort){
  const list = books.slice();
  if (sort==="popular"){
    const plays = {}; history().forEach(x=>plays[x.bookId]=(plays[x.bookId]||0)+1);
    return list.sort((a,b)=>(plays[b.id]||0)-(plays[a.id]||0) || b.count-a.count);
  }
  if (sort==="new") return list.sort((a,b)=>(b.createdAt||b.updatedAt||0)-(a.createdAt||a.updatedAt||0));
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

/* ---------- 도서목록 ---------- */
const SORTS = {title:"제목순", new:"신규", popular:"인기"};
function listView(){ return homeView(); }
function homeView(){
  const f = S.filter;
  const chipRow = (key, opts) => h("div",{class:"chips",role:"group"}, Object.entries(opts).map(([v,l])=>
    h("button",{class:"chip",type:"button","aria-pressed":String(f[key]===v), onclick:()=>{ f[key]=v; homeView(); }}, l)));
  let list = S.books.filter(b=>(f.grade==="all"||b.grade===f.grade)&&(f.lang==="all"||b.lang===f.lang));
  if (f.sort && f.sort!=="title") list = sortBooks(list, f.sort==="pick" ? "pick" : f.sort);
  if (f.q.trim()){ const q=f.q.trim().toLowerCase(); list = list.filter(b=>(b.title+" "+b.author).toLowerCase().includes(q)); }
  const search = h("input",{class:"search",type:"search",id:"q",placeholder:"책 제목이나 지은이로 찾기",value:f.q,
    oninput:e=>{ f.q=e.target.value; const pos=e.target.selectionStart; homeView(); const el=document.getElementById("q"); el.focus(); try{el.setSelectionRange(pos,pos);}catch{} }});
  show(
    h("section",{class:"hello"}, h("h1",null,"도서목록"), h("p",null,"읽은 책을 골라 문제를 풀어 보세요.")),
    h("div",{class:"filters"},
      search,
      chipRow("grade",{all:"전체 학년",...GRADES}),
      new Set(S.books.map(b=>b.lang)).size > 1 ? chipRow("lang",{all:"모든 언어",...LANGS}) : null,
      chipRow("sort",{title:"제목순", popular:"인기", new:"신규", pick:"추천"})),
    S.loadErr ? h("p",{class:"empty"},S.loadErr)
    : list.length ? h("div",{class:"grid"}, list.map(b=>{
        const best = bestOf(b.id, "all");
        return h("a",{class:"card",href:"#book/"+encodeURIComponent(b.id)},
          coverEl(b), h("div",{class:"t"},b.title), h("div",{class:"a"},b.author),
          h("div",{class:"tags"}, h("span",{class:"tag acc"},GRADES[b.grade]||""), h("span",{class:"tag"},`${b.count}문제`),
            best ? h("span",{class:"tag star"},`최고 ${best.score}/${best.total}`) : null));
      }))
    : h("p",{class:"empty"}, S.books.length ? "조건에 맞는 책이 없어요. 다른 학년을 눌러 보세요." : "아직 준비된 책이 없어요."));
}

/* ---------- 내 책장: 문제를 푼 책 ---------- */
function needLogin(title){
  return [h("section",{class:"hello"}, h("h1",null,title)),
    h("div",{class:"empty"}, h("p",null,"로그인하면 읽은 책과 기록을 모아 볼 수 있어요."), h("button",{class:"btn primary",type:"button",onclick:openLogin},"로그인"))];
}
function shelfView(){
  if (!profile()) return show(...needLogin("내 책장"));
  const read = readBookIds();
  const list = S.books.filter(b=>read.has(b.id));
  show(h("section",{class:"hello"}, h("h1",null,"내 책장"), h("p",null, list.length ? `문제를 푼 책 ${list.length}권이에요.` : "아직 문제를 푼 책이 없어요.")),
    list.length ? h("div",{class:"grid"}, list.map(b=>{ const best = bestOf(b.id,"all");
      return h("a",{class:"card",href:"#book/"+encodeURIComponent(b.id)}, coverEl(b), h("div",{class:"t"},b.title),
        h("div",{class:"tags"}, best ? h("span",{class:"tag star"},`전체 최고 ${best.score}/${best.total}`) : h("span",{class:"tag"},"챕터별로 풀었어요"))); }))
    : h("p",{class:"empty"}, h("a",{class:"btn primary",href:"#books"},"책 고르러 가기")));
}
/* ---------- 독서기록: 푼 기록 ---------- */
function logView(){
  if (!profile()) return show(...needLogin("독서기록"));
  const hs = history().slice().reverse();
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
function bestOf(bookId, part){
  const r = store.get(bestKey(bookId, part));
  return r && r.total ? r : null;
}
async function bookView(id){
  show(h("p",{class:"loading"},"불러오는 중…"));
  let b; try{ b = await loadBook(id); }catch{ return show(h("p",{class:"empty"},"이 책을 찾을 수 없어요."), h("p",{class:"empty"},h("a",{href:"#"},"책 목록으로"))); }
  if (!S.sel || S.sel.bookId!==b.id) S.sel = {bookId:b.id, chs:new Set(b.chapters.map(c=>c.no)), want:10, n:0};
  renderBook(b);
}
function renderBook(b){
  const sel = S.sel;
  const chs = b.chapters.filter(c=>sel.chs.has(c.no)).map(c=>c.no);
  const pool = b.questions.filter(q=>sel.chs.has(q.chapter)).length;
  const allOn = chs.length===b.chapters.length;
  const steps = [...COUNT_STEPS.filter(n=>n<pool), pool].filter((n,i,a)=>n>0 && a.indexOf(n)===i);
  // 아이가 고른 문제 수(want)를 기억해 두고, 고른 챕터에 문제가 그보다 적으면 가능한 만큼만
  sel.n = steps.filter(n=>n<=sel.want).pop() || steps[0] || 0;
  const part = chs.length ? partKey(b, chs) : "";
  const best = part ? bestOf(b.id, part) : null;
  const toggle = no => { if (sel.chs.has(no)) sel.chs.delete(no); else sel.chs.add(no); renderBook(b); };
  const scrollY = window.scrollY;
  show(
    h("a",{href:"#books",class:"small"},"← 도서목록"),
    h("div",{class:"book",style:"margin-top:12px"},
      coverEl(b),
      h("div",{style:"min-width:0"},
        h("h1",null,b.title),
        h("p",{class:"muted",style:"margin:6px 0"}, [b.author,b.publisher].filter(Boolean).join(" · ")),
        h("div",{class:"tags"}, h("span",{class:"tag acc"},GRADES[b.grade]||""), h("span",{class:"tag"},LANGS[b.lang]||""), h("span",{class:"tag"},`${b.chapters.length}개 챕터 · ${b.count}문제`)))),
    h("section",{class:"pick"},
      h("h2",null,"1. 어디까지 읽었나요?"),
      h("p",{class:"small muted",style:"margin:2px 0 10px"},"읽은 챕터를 모두 눌러 주세요. 여러 개를 고를 수 있어요."),
      h("div",{class:"ch-list"},
        h("button",{type:"button",class:"ch pickable all-ch","aria-pressed":String(allOn),
          onclick:()=>{ sel.chs = allOn ? new Set() : new Set(b.chapters.map(c=>c.no)); renderBook(b); }},
          h("span",{class:"box","aria-hidden":"true"}), h("div",{class:"info"}, h("b",null,"전체"), h("span",null,`모든 챕터 · ${b.count}문제`))),
        b.chapters.map(c=>h("button",{type:"button",class:"ch pickable","aria-pressed":String(sel.chs.has(c.no)),onclick:()=>toggle(c.no)},
          h("span",{class:"box","aria-hidden":"true"}),
          h("span",{class:"no"},`${c.no}장`),
          h("div",{class:"info"}, h("b",null,c.title), h("span",null,`${c.count}문제`))))),
      h("h2",{style:"margin-top:24px"},"2. 몇 문제를 풀까요?"),
      pool ? h("div",{class:"chips counts",role:"group","aria-label":"문제 수"}, steps.map(n=>
        h("button",{class:"chip big",type:"button","aria-pressed":String(sel.n===n),onclick:()=>{ sel.want = n===pool ? Infinity : n; renderBook(b); }}, n===pool && n>COUNT_STEPS[0] ? `모두 ${n}` : `${n}문제`)))
        : h("p",{class:"small muted"},"먼저 챕터를 골라 주세요."),
      h("div",{class:"go"},
        h("div",{class:"small muted"}, pool ? `${chs.length===b.chapters.length?"전체":chs.length+"개 챕터"}에서 ${sel.n}문제` : "챕터를 골라 주세요",
          best ? h("div",null,`이 챕터들 최고 기록 ${best.score} / ${best.total}`) : null),
        pool ? h("a",{class:"btn primary",href:`#play/${encodeURIComponent(b.id)}/${encodeURIComponent(part)}/${sel.n}`},"문제 풀기")
             : h("button",{class:"btn primary",type:"button",disabled:true},"문제 풀기"))));
  window.scrollTo(0, scrollY);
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
  const label = key==="all" ? "전체" : chs.length===1 ? `${chs[0]}장 ${(b.chapters.find(c=>c.no===chs[0])||{}).title||""}` : `${chs.length}개 챕터`;
  S.sel = {bookId:b.id, chs:new Set(chs), want:(S.sel&&S.sel.bookId===b.id&&S.sel.want)||count, n:count};
  S.play = {
    book:b, part:key, n:count, label, retry: !!onlyIds,
    list: qs.map(q=>({...q, order:shuffle([0,1,2,3])})),
    i:0, picked:null, right:0, wrong:[],
  };
  playView();
}
function playView(){
  const p = S.play, q = p.list[p.i], total = p.list.length;
  const answered = p.picked != null;
  const isRight = answered && p.picked === q.answer;
  const opts = h("div",{class:"opts",role:"group","aria-label":"보기"}, q.order.map((ci,k)=>{
    let cls = "opt";
    if (answered){ if (ci===q.answer) cls+=" right"; else if (ci===p.picked) cls+=" wrong"; else cls+=" dim"; }
    return h("button",{class:cls,type:"button",disabled:answered,onclick:()=>pick(ci)}, h("span",{class:"n"},k+1), h("span",null,q.choices[ci]));
  }));
  const rightPos = q.order.indexOf(q.answer);
  show(h("div",{class:"play"},
    h("div",{class:"play-top"},
      h("a",{class:"btn sm",href:`#book/${encodeURIComponent(p.book.id)}`,"aria-label":"그만 풀기"},"✕"),
      h("div",{class:"where"}, `${p.book.title} · ${p.label}${p.retry?" (틀린 문제)":""}`),
      h("span",{class:"count"},`${p.i+1} / ${total}`)),
    h("div",{class:"bar","aria-hidden":"true"}, h("i",{style:`width:${Math.round((p.i+(answered?1:0))/total*100)}%`})),
    h("div",{class:"qcard"},
      h("p",{class:"q"}, q.question),
      opts,
      answered ? h("div",{class:"fb "+(isRight?"good":"bad"),role:"status"},
        h("b",null, isRight ? pickCheer() : "아쉬워요!"),
        isRight ? null : h("div",null,`정답은 ${NUMS[rightPos]} ${q.choices[q.answer]}`)) : null,
      answered ? h("button",{class:"btn sun next",type:"button",id:"nextBtn",onclick:next}, p.i+1<total ? "다음 문제" : "결과 보기") : null)));
  if (answered) document.getElementById("nextBtn").focus({preventScroll:true});
}
const CHEERS = ["정답이에요!","맞았어요!","훌륭해요!","잘 읽었네요!","딩동댕!"];
function pickCheer(){ return CHEERS[(S.play.i + S.play.right) % CHEERS.length]; }
function pick(ci){
  const p = S.play; if (p.picked != null) return;
  p.picked = ci; const q = p.list[p.i];
  if (ci === q.answer) p.right++; else p.wrong.push(q);
  playView();
}
function next(){
  const p = S.play;
  if (p.i+1 < p.list.length){ p.i++; p.picked=null; playView(); window.scrollTo({top:0}); }
  else resultView();
}
document.addEventListener("keydown", e=>{
  const p = S.play; if (!p || !location.hash.startsWith("#play/")) return;
  if (p.picked == null && /^[1-4]$/.test(e.key)){ pick(p.list[p.i].order[Number(e.key)-1]); }
  else if (p.picked != null && e.key === "Enter" && document.activeElement?.id !== "nextBtn"){ next(); }
});

function resultView(){
  const p = S.play, total = p.list.length, score = p.right;
  const ratio = score/total;
  const stars = ratio >= .9 ? 3 : ratio >= .7 ? 2 : ratio >= .4 ? 1 : 0;
  if (!p.retry){
    const k = bestKey(p.book.id, p.part), prev = store.get(k);
    if (!prev || !prev.total || score/total > prev.score/prev.total || (score/total === prev.score/prev.total && total > prev.total)) store.set(k, {score, total, at:Date.now()});
    if (!p.saved){ p.saved = true; const hs = history(); hs.push({bookId:p.book.id, part:p.part, label:p.label, score, total, at:Date.now()}); store.set("history", hs.slice(-500)); }
  }
  const msg = ratio===1 ? "모두 맞혔어요! 생각이 쑥쑥 자랐어요!" : ratio>=.7 ? "아주 잘했어요! 조금만 더 하면 모두 맞힐 수 있어요." : ratio>=.4 ? "좋아요! 틀린 부분을 다시 읽고 도전해 봐요." : "책을 한 번 더 읽고 다시 도전해 볼까요?";
  const bookHref = `#book/${encodeURIComponent(p.book.id)}`;
  show(h("div",{class:"result"},
    h("div",{class:"muted small"}, `${p.book.title} · ${p.label}${p.retry?" (틀린 문제)":""}`),
    h("div",{class:"stars","aria-label":`별 ${stars}개`}, [0,1,2].map(i=>h("span",{class:i<stars?"":"off"},"★"))),
    h("div",{class:"score"}, score, h("small",null,` / ${total}`)),
    h("p",{class:"msg"}, msg),
    h("div",{class:"row"},
      p.wrong.length ? h("button",{class:"btn sun",type:"button",onclick:()=>startPlay(p.book.id, p.part, p.n, p.wrong.map(q=>q.id))},`틀린 문제 다시 풀기 (${p.wrong.length})`) : null,
      h("button",{class:"btn",type:"button",onclick:()=>startPlay(p.book.id, p.part, p.n)},"새 문제로 다시"),
      h("a",{class:"btn primary",href:bookHref},"챕터 다시 고르기")),
    p.wrong.length ? h("div",{class:"review"}, h("h2",null,"틀린 문제 살펴보기"),
      p.wrong.map(q=>h("div",{class:"rv"}, h("div",null,q.question), h("div",{class:"a"},`정답: ${q.choices[q.answer]}`)))) : null));
}

route();
