"use strict";
const LANGS = {ko:"한글", en:"영어"};
const GRADES = {pre:"예비초", g12:"초1~2", g34:"초3~4", g56:"초5~6"};
const NUMS = ["①","②","③","④"];
const app = document.getElementById("app");

const S = { books:null, loadErr:"", filter:{grade:"all", lang:"all", q:""}, bookCache:{}, play:null };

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
// #book/<id>  ·  #play/<id>/<all|장번호>
async function route(){
  const parts = location.hash.replace(/^#\/?/,"").split("/").map(decodeURIComponent);
  if (S.books == null) await loadBooks();
  window.scrollTo(0,0);
  if (parts[0]==="book" && parts[1]) return bookView(parts[1]);
  if (parts[0]==="play" && parts[1]) return startPlay(parts[1], parts[2]||"all");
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
    h("section",{class:"hello"}, h("h1",null,"어떤 책을 읽었나요?"), h("p",null,"읽은 책을 골라 문제를 풀어 보세요. 한 문제씩 풀면서 책 꼭대기까지 올라가요!")),
    h("div",{class:"filters"},
      chipRow("grade",{all:"전체 학년",...GRADES}),
      new Set(S.books.map(b=>b.lang)).size > 1 ? chipRow("lang",{all:"모든 언어",...LANGS}) : null,
      S.books.length > 6 ? search : null),
    S.loadErr ? h("p",{class:"empty"},S.loadErr)
    : list.length ? h("div",{class:"grid"}, list.map(b=>{
        const best = store.get(bestKey(b.id,"all"));
        return h("a",{class:"card",href:"#book/"+encodeURIComponent(b.id)},
          coverEl(b), h("div",{class:"t"},b.title), h("div",{class:"a"},b.author),
          h("div",{class:"tags"}, h("span",{class:"tag acc"},GRADES[b.grade]||""), h("span",{class:"tag"},`${b.count}문제`),
            best ? h("span",{class:"tag star"},`최고 ${best.score}/${best.total}`) : null));
      }))
    : h("p",{class:"empty"}, S.books.length ? "조건에 맞는 책이 없어요. 다른 학년을 눌러 보세요." : "아직 준비된 책이 없어요."));
}

/* ---------- 책 화면 ---------- */
async function bookView(id){
  show(h("p",{class:"loading"},"불러오는 중…"));
  let b; try{ b = await loadBook(id); }catch{ return show(h("p",{class:"empty"},"이 책을 찾을 수 없어요."), h("p",{class:"empty"},h("a",{href:"#"},"책 목록으로"))); }
  const best = part => store.get(bestKey(b.id, part));
  const allBest = best("all");
  show(
    h("a",{href:"#",class:"small"},"← 책 목록"),
    h("div",{class:"book",style:"margin-top:12px"},
      coverEl(b),
      h("div",{style:"min-width:0"},
        h("h1",null,b.title),
        h("p",{class:"muted",style:"margin:6px 0"}, [b.author,b.publisher].filter(Boolean).join(" · ")),
        h("div",{class:"tags"}, h("span",{class:"tag acc"},GRADES[b.grade]||""), h("span",{class:"tag"},LANGS[b.lang]||""), h("span",{class:"tag"},`${b.chapters.length}개 챕터 · ${b.count}문제`)))),
    h("div",{class:"all"},
      h("div",null, h("b",null,"처음부터 끝까지 풀기"), h("div",{class:"small muted"}, allBest ? `최고 기록 ${allBest.score} / ${allBest.total}` : `${b.count}문제`)),
      h("a",{class:"btn primary",href:`#play/${encodeURIComponent(b.id)}/all`},"전체 풀기")),
    h("h2",{style:"margin-top:26px;font-size:21px"},"챕터별로 풀기"),
    h("div",{class:"ch-list"}, b.chapters.map(c=>{
      const bc = best(String(c.no));
      return h("div",{class:"ch"},
        h("span",{class:"no"},`${c.no}장`),
        h("div",{class:"info"}, h("b",null,c.title), h("span",null, bc ? `${c.count}문제 · 최고 ${bc.score}/${bc.total}${bc.score===bc.total?" ★":""}` : `${c.count}문제`)),
        h("a",{class:"btn sm",href:`#play/${encodeURIComponent(b.id)}/${c.no}`},"풀기"));
    })));
}

/* ---------- 문제 풀기 ---------- */
async function startPlay(id, part, onlyIds){
  let b; try{ b = await loadBook(id); }catch{ return show(h("p",{class:"empty"},"이 책을 찾을 수 없어요.")); }
  let qs = part==="all" ? b.questions : b.questions.filter(q=>String(q.chapter)===String(part));
  if (onlyIds) qs = qs.filter(q=>onlyIds.includes(q.id));
  if (!qs.length) return bookView(id);
  const chap = b.chapters.find(c=>String(c.no)===String(part));
  S.play = {
    book:b, part, label: part==="all" ? "전체 문제" : `${chap?chap.no+"장 "+chap.title:""}`, retry: !!onlyIds,
    list: qs.map(q=>{ const order = shuffle([0,1,2,3]); return {...q, order}; }),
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
        isRight ? null : h("div",null,`정답은 ${NUMS[rightPos]} ${q.choices[q.answer]}`),
        !isRight && q.hint ? h("div",{class:"hint"},`책 ${q.hint.replace(/^p\./,"")}쪽을 다시 읽어 보세요.`) : null) : null,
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
    if (!prev || score > prev.score) store.set(k, {score, total, at:Date.now()});
  }
  const msg = ratio===1 ? "모두 맞혔어요! 책 꼭대기에 올랐어요!" : ratio>=.7 ? "아주 잘했어요! 조금만 더 오르면 꼭대기예요." : ratio>=.4 ? "좋아요! 틀린 부분을 다시 읽고 도전해 봐요." : "책을 한 번 더 읽고 다시 도전해 볼까요?";
  const bookHref = `#book/${encodeURIComponent(p.book.id)}`;
  show(h("div",{class:"result"},
    h("div",{class:"muted small"}, `${p.book.title} · ${p.label}${p.retry?" (틀린 문제)":""}`),
    h("div",{class:"stars","aria-label":`별 ${stars}개`}, [0,1,2].map(i=>h("span",{class:i<stars?"":"off"},"★"))),
    h("div",{class:"score"}, score, h("small",null,` / ${total}`)),
    h("p",{class:"msg"}, msg),
    h("div",{class:"row"},
      p.wrong.length ? h("button",{class:"btn sun",type:"button",onclick:()=>startPlay(p.book.id, p.part, p.wrong.map(q=>q.id))},`틀린 문제 다시 풀기 (${p.wrong.length})`) : null,
      h("button",{class:"btn",type:"button",onclick:()=>startPlay(p.book.id, p.part)},"처음부터 다시"),
      h("a",{class:"btn primary",href:bookHref},"다른 챕터 풀기")),
    p.wrong.length ? h("div",{class:"review"}, h("h2",null,"틀린 문제 살펴보기"),
      p.wrong.map(q=>h("div",{class:"rv"}, h("div",null,q.question), h("div",{class:"a"},`정답: ${q.choices[q.answer]}`), q.hint ? h("div",{class:"h"},`책 ${q.hint.replace(/^p\./,"")}쪽`) : null))) : null));
}

route();
