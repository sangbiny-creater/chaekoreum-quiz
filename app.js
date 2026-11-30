"use strict";
const LANGS = {ko:"한글", en:"영어"};
const GRADES = {pre:"예비초", g12:"초1~2", g34:"초3~4", g56:"초5~6"};
const NUMS = ["①","②","③","④"];
const app = document.getElementById("app");

const S = { books:null, loadErr:"", filter:{grade:"all", lang:"all", q:""}, bookCache:{}, play:null, sel:null };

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
function shuffle(a){ a=a.slice(); for (let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function coverEl(b){ return h("div",{class:"cover"}, b.cover ? h("img",{src:b.cover, alt:b.title+" 표지", loading:"lazy"}) : h("span",null,b.title)); }
function show(...nodes){ app.replaceChildren(...nodes); }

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
// #book/<id>  ·  #play/<id>/<all|장번호,장번호…>/<문제 수>
async function route(){
  const parts = location.hash.replace(/^#\/?/,"").split("/").map(decodeURIComponent);
  if (S.books == null) await loadBooks();
  window.scrollTo(0,0);
  if (parts[0]==="book" && parts[1]) return bookView(parts[1]);
  if (parts[0]==="play" && parts[1]) return startPlay(parts[1], parts[2]||"all", parseInt(parts[3],10)||0);
  homeView();
}
window.addEventListener("hashchange", route);

/* ---------- 첫 화면 ---------- */
function homeView(){
  const f = S.filter;
  const chipRow = (key, opts) => h("div",{class:"chips",role:"group"}, Object.entries(opts).map(([v,l])=>
    h("button",{class:"chip",type:"button","aria-pressed":String(f[key]===v), onclick:()=>{ f[key]=v; homeView(); }}, l)));
  let list = S.books.filter(b=>(f.grade==="all"||b.grade===f.grade)&&(f.lang==="all"||b.lang===f.lang));
  if (f.q.trim()){ const q=f.q.trim().toLowerCase(); list = list.filter(b=>(b.title+" "+b.author).toLowerCase().includes(q)); }
  const search = h("input",{class:"search",type:"search",id:"q",placeholder:"책 제목이나 지은이로 찾기",value:f.q,
    oninput:e=>{ f.q=e.target.value; const pos=e.target.selectionStart; homeView(); const el=document.getElementById("q"); el.focus(); try{el.setSelectionRange(pos,pos);}catch{} }});
  show(
    h("section",{class:"hello"}, h("h1",null,"어떤 책을 읽었나요?"), h("p",null,"읽은 책을 골라 문제를 풀어 보세요. 한 문제씩 풀 때마다 생각이 쑥쑥 자라요!")),
    h("div",{class:"filters"},
      chipRow("grade",{all:"전체 학년",...GRADES}),
      new Set(S.books.map(b=>b.lang)).size > 1 ? chipRow("lang",{all:"모든 언어",...LANGS}) : null,
      S.books.length > 6 ? search : null),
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
    h("a",{href:"#",class:"small"},"← 책 목록"),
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
