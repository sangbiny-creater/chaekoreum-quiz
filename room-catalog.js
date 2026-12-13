// 책자람 '내 방' 아이템 분류 · 기본 카탈로그 · 방 설정 (사이트 room.js · app.js · 백오피스 admin/room.js 공용)
//  관리자가 백오피스 '내 방' 탭에서 고친 내용은 Firestore site/room 문서 { items, sizes, sellRate, updatedAt } 에 저장되고,
//  사이트는 그 문서가 있으면 그걸 쓰고 없으면 아래 DEFAULT_* 를 쓴다. 분류(CATS)는 코드에만 둔다 (사이트·백오피스가 같은 분류를 씀).

// 분류: 큰 분류(탭) → 작은 분류(칩). 작은 분류마다 놓는 방식(place)이 정해져 있다
//  place: floor = 바닥에 놓는 가구 · flat = 바닥에 까는 것(러그, 다른 가구와 겹쳐도 됨) · wall = 벽에 거는 것 · cover = 창문 위에 다는 것(커튼)
//         floortex = 바닥재(바닥 전체) · walltex = 벽지(벽 전체) · avatar = 옷(아바타 그림을 바꿈) · pet = 펫(바닥 한 칸, 살짝 움직임)
export const CATS = [
  { id: "furniture", name: "가구", subs: [
    { id: "bed", name: "침대", place: "floor" },
    { id: "seat", name: "소파·의자", place: "floor" },
    { id: "table", name: "책상·테이블", place: "floor" },
    { id: "storage", name: "책장·수납", place: "floor" },
    { id: "living", name: "주방·거실", place: "floor" }] },
  { id: "deco", name: "소품", subs: [
    { id: "light", name: "조명", place: "floor" },
    { id: "plant", name: "화분", place: "floor" },
    { id: "rug", name: "러그", place: "flat" },
    { id: "etc", name: "장식", place: "floor" }] },
  { id: "wall", name: "벽 꾸미기", subs: [
    { id: "window", name: "창문", place: "wall" },
    { id: "curtain", name: "커튼", place: "cover" },
    { id: "frame", name: "액자·벽장식", place: "wall" }] },
  { id: "room", name: "벽지·바닥", subs: [
    { id: "wallpaper", name: "벽지", place: "walltex" },
    { id: "flooring", name: "바닥재", place: "floortex" }] },
  { id: "pet", name: "펫", subs: [
    { id: "pet", name: "펫", place: "pet" },
    { id: "pethouse", name: "펫 집", place: "floor" }] },
  { id: "outfit", name: "옷", subs: [
    { id: "outfit", name: "옷", place: "avatar" }] },
];
export const SUBS = Object.fromEntries(CATS.flatMap((c) => c.subs.map((s) => [s.id, { ...s, top: c.id, topName: c.name }])));
export const placeOf = (it) => it.place || (SUBS[it.cat] && SUBS[it.cat].place) || "floor";
export const isPlaced = (it) => ["floor", "flat", "wall", "cover", "pet"].includes(placeOf(it));

// 살 수 있는 단계: 사이트의 성장 단계(0 씨앗 ~ 8 아름드리)와 같다 (app.js STAGES)
export const STAGE_NAMES = ["씨앗", "새싹", "떡잎", "잎새", "꽃송이", "열매", "꿈나무", "큰나무", "아름드리"];
export const stageText = (n) => `${n}단계 ${STAGE_NAMES[n] || ""}`.trim();

// 아이템 한 개:
//  id(영문·숫자, 바꾸면 안 됨 — 아이들이 산 기록이 id로 남음) · name · cat(작은 분류 id) · price(P) · level(살 수 있는 단계)
//  img(img/room/ 안의 파일 이름) · back(뒷모습 그림, 의자처럼 4방향) · w,h(바닥 칸 수, 0.5m 한 칸) · dw(그림 너비, 바닥 타일 1칸=1)
//  lift(그림을 아래로 내리는 px) · hm(벽에 거는 높이 m) · starter(처음부터 주는 개수, 팔 수 없음) · hidden(가게에서 숨김) · desc
export const DEFAULT_ITEMS = [
  { id: "bed", name: "나무 침대", cat: "bed", price: 300, level: 0, img: "bed.webp", w: 2, h: 4, dw: 1.5, lift: 4, starter: 1 },
  { id: "sofa", name: "독서 소파", cat: "seat", price: 250, level: 0, img: "sofa.webp", w: 2, h: 2, dw: 0.95, lift: 5, starter: 1 },
  { id: "chair", name: "나무 의자", cat: "seat", price: 80, level: 0, img: "chair.webp", back: "chair_back.webp", w: 1, h: 1, dw: 0.5, lift: 3, starter: 2 },
  { id: "desk", name: "공부 책상", cat: "table", price: 200, level: 0, img: "desk.webp", w: 2, h: 1, dw: 0.86, lift: 4, starter: 1 },
  { id: "shelf", name: "어린이 책장", cat: "storage", price: 200, level: 0, img: "shelf.webp", w: 2, h: 1, dw: 0.8, lift: 3, starter: 1 },
  { id: "lamp", name: "스탠드 조명", cat: "light", price: 80, level: 0, img: "lamp.webp", w: 1, h: 1, dw: 0.42, lift: 3, starter: 2 },
  { id: "plant", name: "초록 화분", cat: "plant", price: 60, level: 0, img: "plant.webp", w: 1, h: 1, dw: 0.36, lift: 3, starter: 3 },
  { id: "rug", name: "동그란 러그", cat: "rug", price: 120, level: 0, img: "rug.webp", w: 3, h: 3, dw: 1.45, lift: 2, starter: 1 },
  { id: "window", name: "나무 창문", cat: "window", price: 100, level: 0, img: "window.webp", dw: 51 / 128, hm: 1.38, starter: 2 },
  { id: "curtain", name: "커튼", cat: "curtain", price: 80, level: 0, img: "curtain.webp", dw: 71.5 / 128, hm: 1.415, starter: 2 },
  { id: "frame", name: "스티커 액자", cat: "frame", price: 50, level: 0, img: "frame.webp", dw: 0.36, hm: 1.5, starter: 2 },
  // 2026-12-13 GPT 시트에서 자른 테마 가구 (img/room/<이름>_01~12.webp). b 기본 0단계 · 테마 1단계 +100P · 특별 2단계 +200P
  { id: "bed_01", name: "구름 침대", cat: "bed", price: 300, level: 0, img: "bed_01.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_02", name: "분홍 물방울 침대", cat: "bed", price: 300, level: 0, img: "bed_02.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_03", name: "리본 공주 침대", cat: "bed", price: 400, level: 1, img: "bed_03.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_04", name: "달님 침대", cat: "bed", price: 400, level: 1, img: "bed_04.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_05", name: "새싹 침대", cat: "bed", price: 300, level: 0, img: "bed_05.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_06", name: "곰돌이 침대", cat: "bed", price: 400, level: 1, img: "bed_06.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_07", name: "토끼 침대", cat: "bed", price: 400, level: 1, img: "bed_07.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_08", name: "공룡 침대", cat: "bed", price: 400, level: 1, img: "bed_08.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_09", name: "고래 침대", cat: "bed", price: 500, level: 2, img: "bed_09.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_10", name: "성 침대", cat: "bed", price: 500, level: 2, img: "bed_10.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_11", name: "딸기 침대", cat: "bed", price: 500, level: 2, img: "bed_11.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "bed_12", name: "우주 로켓 침대", cat: "bed", price: 500, level: 2, img: "bed_12.webp", w: 2, h: 4, dw: 1.5, lift: 4 },
  { id: "wardrobe_01", name: "원목 옷장", cat: "storage", price: 250, level: 0, img: "wardrobe_01.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_02", name: "하얀 옷장", cat: "storage", price: 250, level: 0, img: "wardrobe_02.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_03", name: "왕관 공주 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_03.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_04", name: "구름 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_04.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_05", name: "새싹 옷장", cat: "storage", price: 250, level: 0, img: "wardrobe_05.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_06", name: "곰돌이 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_06.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_07", name: "토끼 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_07.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_08", name: "별밤 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_08.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_09", name: "고래 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_09.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_10", name: "성 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_10.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_11", name: "딸기 케이크 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_11.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wardrobe_12", name: "공룡 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_12.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_01", name: "원목 책상", cat: "table", price: 200, level: 0, img: "desk_01.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_02", name: "하얀 책상", cat: "table", price: 200, level: 0, img: "desk_02.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_03", name: "왕관 공주 책상", cat: "table", price: 300, level: 1, img: "desk_03.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_04", name: "별밤 책상", cat: "table", price: 400, level: 2, img: "desk_04.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_05", name: "새싹 책상", cat: "table", price: 200, level: 0, img: "desk_05.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_06", name: "곰돌이 책상", cat: "table", price: 300, level: 1, img: "desk_06.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_07", name: "토끼 책상", cat: "table", price: 300, level: 1, img: "desk_07.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_08", name: "공룡 책상", cat: "table", price: 300, level: 1, img: "desk_08.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_09", name: "고래 책상", cat: "table", price: 400, level: 2, img: "desk_09.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_10", name: "성 책상", cat: "table", price: 400, level: 2, img: "desk_10.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_11", name: "딸기 책상", cat: "table", price: 400, level: 2, img: "desk_11.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "desk_12", name: "우주 로켓 책상", cat: "table", price: 400, level: 2, img: "desk_12.webp", w: 2, h: 2, dw: 1.0, lift: 4 },
  { id: "wall_basic", name: "기본 벽지", cat: "wallpaper", price: 0, level: 0, img: "wall.webp", starter: 1 },
  { id: "floor_basic", name: "기본 나무 바닥", cat: "flooring", price: 0, level: 0, img: "floor.webp", starter: 1 },
  { id: "outfit_basic", name: "기본 옷", cat: "outfit", price: 0, level: 0, img: "avatar.webp", starter: 1 },
];
// 방 크기: [읽은 책 수, 한 변 칸 수]. 읽은 책 = 문제가 있는 모든 챕터를 한 번 이상 푼 책 (points.js POLICY.roomSizes 와 처음 값이 같음)
export const DEFAULT_SIZES = [[0, 4], [3, 5], [6, 6], [10, 7], [15, 8], [22, 9], [30, 10]];
// 되팔 때 돌려주는 비율 (산 값 × 비율, 내림)
export const DEFAULT_SELL_RATE = 0.5;
export const MAX_ROOM = 10;

export function normConfig(d) {
  const items = Array.isArray(d && d.items) && d.items.length ? d.items : DEFAULT_ITEMS;
  const sizes = Array.isArray(d && d.sizes) && d.sizes.length ? d.sizes.map((x) => Array.isArray(x) ? x : [x.need, x.size]) : DEFAULT_SIZES;
  const sellRate = d && typeof d.sellRate === "number" ? d.sellRate : DEFAULT_SELL_RATE;
  return { items: items.map((x) => ({ ...x })), sizes: sizes.map((x) => [Number(x[0]) || 0, Math.min(MAX_ROOM, Number(x[1]) || 4)]).sort((a, b) => a[0] - b[0]), sellRate, updatedAt: (d && d.updatedAt) || 0 };
}
export const sellPrice = (it, rate) => Math.floor((it.price || 0) * rate);
// Firestore 에는 sizes 를 [[0,4],...] 로 못 넣어서(배열 안 배열) {need,size} 로 바꿔 저장
export const sizesForDb = (sizes) => sizes.map(([need, size]) => ({ need, size }));
// 기본 벽지·바닥·옷 id (작은 분류의 첫 starter)
export const defaultOf = (items, cat) => (items.find((x) => x.cat === cat && x.starter) || items.find((x) => x.cat === cat) || {}).id;
