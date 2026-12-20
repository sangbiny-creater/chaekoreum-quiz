// 책자람 '내 방' 아이템 분류 · 기본 카탈로그 · 방 설정 (사이트 room.js · app.js · 백오피스 admin/room.js 공용)
//  관리자가 백오피스 '내 방' 탭에서 고친 내용은 Firestore site/room 문서 { items, sizes, sellRate, updatedAt } 에 저장되고,
//  사이트는 그 문서가 있으면 그걸 쓰고 없으면 아래 DEFAULT_* 를 쓴다. 분류(CATS)는 코드에만 둔다 (사이트·백오피스가 같은 분류를 씀).

// 분류: 큰 분류(탭) → 작은 분류(칩). 작은 분류마다 놓는 방식(place)이 정해져 있다
//  place: floor = 바닥에 놓는 가구 · flat = 바닥에 까는 것(러그, 다른 가구와 겹쳐도 됨) · wall = 벽에 거는 것 · cover = 창문 위에 다는 것(커튼)
//         floortex = 바닥재(바닥 전체) · walltex = 벽지(벽 전체) · avatar = 캐릭터 머리·옷(캐릭터 그림 전체를 바꿈) · pet = 펫(바닥 한 칸, 살짝 움직임)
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
  { id: "wall", name: "벽꾸미기", subs: [
    { id: "window", name: "창문", place: "wall" },
    { id: "curtain", name: "커튼", place: "cover" },
    { id: "frame", name: "액자·벽장식", place: "wall" }] },
  { id: "wallp", name: "벽지", subs: [
    { id: "wallpaper", name: "벽지", place: "walltex" }] },
  { id: "floor", name: "바닥", subs: [
    { id: "flooring", name: "바닥재", place: "floortex" }] },
  { id: "pet", name: "펫", subs: [
    { id: "pet", name: "펫", place: "pet" },
    { id: "pethouse", name: "펫 집", place: "floor" }] },
  { id: "avatar", name: "캐릭터", subs: [
    { id: "hair", name: "머리", place: "avatar" },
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
  // 테마 침대 (img/room/bed_01~12.webp, 2026-12-19 가이드 모형 위에 다시 그린 그림으로 교체). b 기본 0단계 · 테마 1단계 +100P · 특별 2단계 +200P
  { id: "bed_01", name: "구름 침대", cat: "bed", price: 300, level: 0, img: "bed_01.webp", w: 2, h: 4, dw: 1.61, lift: 12 },
  { id: "bed_02", name: "분홍 물방울 침대", cat: "bed", price: 300, level: 0, img: "bed_02.webp", w: 2, h: 4, dw: 1.67, lift: 12 },
  { id: "bed_03", name: "리본 공주 침대", cat: "bed", price: 400, level: 1, img: "bed_03.webp", w: 2, h: 4, dw: 1.65, lift: 12 },
  { id: "bed_04", name: "달님 침대", cat: "bed", price: 400, level: 1, img: "bed_04.webp", w: 2, h: 4, dw: 1.61, lift: 3 },
  { id: "bed_05", name: "새싹 침대", cat: "bed", price: 300, level: 0, img: "bed_05.webp", w: 2, h: 4, dw: 1.67, lift: 3 },
  { id: "bed_06", name: "곰돌이 침대", cat: "bed", price: 400, level: 1, img: "bed_06.webp", w: 2, h: 4, dw: 1.67, lift: 3 },
  { id: "bed_07", name: "토끼 침대", cat: "bed", price: 400, level: 1, img: "bed_07.webp", w: 2, h: 4, dw: 1.64, lift: 10 },
  { id: "bed_08", name: "공룡 침대", cat: "bed", price: 400, level: 1, img: "bed_08.webp", w: 2, h: 4, dw: 1.75, lift: 10 },
  { id: "bed_09", name: "고래 침대", cat: "bed", price: 500, level: 2, img: "bed_09.webp", w: 2, h: 4, dw: 1.73, lift: 10 },
  { id: "bed_10", name: "성 침대", cat: "bed", price: 500, level: 2, img: "bed_10.webp", w: 2, h: 4, dw: 1.73, lift: 11 },
  { id: "bed_11", name: "딸기 침대", cat: "bed", price: 500, level: 2, img: "bed_11.webp", w: 2, h: 4, dw: 1.70, lift: 11 },
  { id: "bed_12", name: "우주 로켓 침대", cat: "bed", price: 500, level: 2, img: "bed_12.webp", w: 2, h: 4, dw: 1.70, lift: 11 },
  // 2026-12-19 가이드 모형(sheets/01·03·05) 위에 그린 GPT 시트에서 자름. 모형 자리로 맞춰 잘라 dw·lift 가 실제 치수(옷장 1×0.55×1.8, 책상 1×0.55×0.75, 책장 1×0.3×0.8)와 맞음
  { id: "wardrobe_01", name: "원목 옷장", cat: "storage", price: 250, level: 0, img: "wardrobe_01.webp", w: 2, h: 1, dw: 0.89, lift: 6 },
  { id: "wardrobe_02", name: "하얀 옷장", cat: "storage", price: 250, level: 0, img: "wardrobe_02.webp", w: 2, h: 1, dw: 0.89, lift: 6 },
  { id: "wardrobe_03", name: "왕관 공주 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_03.webp", w: 2, h: 1, dw: 0.90, lift: 6 },
  { id: "wardrobe_04", name: "구름 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_04.webp", w: 2, h: 1, dw: 0.90, lift: 7 },
  { id: "wardrobe_05", name: "새싹 옷장", cat: "storage", price: 250, level: 0, img: "wardrobe_05.webp", w: 2, h: 1, dw: 0.89, lift: 7 },
  { id: "wardrobe_06", name: "곰돌이 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_06.webp", w: 2, h: 1, dw: 0.91, lift: 7 },
  { id: "wardrobe_07", name: "토끼 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_07.webp", w: 2, h: 1, dw: 0.91, lift: 7 },
  { id: "wardrobe_08", name: "별밤 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_08.webp", w: 2, h: 1, dw: 0.90, lift: 7 },
  { id: "wardrobe_09", name: "고래 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_09.webp", w: 2, h: 1, dw: 0.90, lift: 7 },
  { id: "wardrobe_10", name: "성 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_10.webp", w: 2, h: 1, dw: 0.92, lift: 6 },
  { id: "wardrobe_11", name: "딸기 케이크 옷장", cat: "storage", price: 450, level: 2, img: "wardrobe_11.webp", w: 2, h: 1, dw: 0.92, lift: 6 },
  { id: "wardrobe_12", name: "공룡 옷장", cat: "storage", price: 350, level: 1, img: "wardrobe_12.webp", w: 2, h: 1, dw: 1.08, lift: 6 },
  { id: "desk_01", name: "원목 책상", cat: "table", price: 200, level: 0, img: "desk_01.webp", w: 2, h: 1, dw: 0.82, lift: 2 },
  { id: "desk_02", name: "하얀 책상", cat: "table", price: 200, level: 0, img: "desk_02.webp", w: 2, h: 1, dw: 0.81, lift: 2 },
  { id: "desk_03", name: "왕관 공주 책상", cat: "table", price: 300, level: 1, img: "desk_03.webp", w: 2, h: 1, dw: 0.82, lift: 2 },
  { id: "desk_04", name: "별밤 책상", cat: "table", price: 400, level: 2, img: "desk_04.webp", w: 2, h: 1, dw: 0.82, lift: 2 },
  { id: "desk_05", name: "새싹 책상", cat: "table", price: 200, level: 0, img: "desk_05.webp", w: 2, h: 1, dw: 0.83, lift: 2 },
  { id: "desk_06", name: "곰돌이 책상", cat: "table", price: 300, level: 1, img: "desk_06.webp", w: 2, h: 1, dw: 0.83, lift: 2 },
  { id: "desk_07", name: "토끼 책상", cat: "table", price: 300, level: 1, img: "desk_07.webp", w: 2, h: 1, dw: 0.83, lift: 3 },
  { id: "desk_08", name: "공룡 책상", cat: "table", price: 300, level: 1, img: "desk_08.webp", w: 2, h: 1, dw: 0.84, lift: 3 },
  { id: "desk_09", name: "고래 책상", cat: "table", price: 400, level: 2, img: "desk_09.webp", w: 2, h: 1, dw: 0.89, lift: 3 },
  { id: "desk_10", name: "성 책상", cat: "table", price: 400, level: 2, img: "desk_10.webp", w: 2, h: 1, dw: 0.83, lift: 6 },
  { id: "desk_11", name: "딸기 책상", cat: "table", price: 400, level: 2, img: "desk_11.webp", w: 2, h: 1, dw: 0.84, lift: 6 },
  { id: "desk_12", name: "우주 로켓 책상", cat: "table", price: 400, level: 2, img: "desk_12.webp", w: 2, h: 1, dw: 0.84, lift: 6 },
  { id: "shelf_01", name: "원목 책장", cat: "storage", price: 200, level: 0, img: "shelf_01.webp", w: 2, h: 1, dw: 0.69, lift: 2 },
  { id: "shelf_02", name: "리본 책장", cat: "storage", price: 200, level: 0, img: "shelf_02.webp", w: 2, h: 1, dw: 0.69, lift: 2 },
  { id: "shelf_03", name: "구름 책장", cat: "storage", price: 300, level: 1, img: "shelf_03.webp", w: 2, h: 1, dw: 0.69, lift: 2 },
  { id: "shelf_04", name: "새싹 책장", cat: "storage", price: 200, level: 0, img: "shelf_04.webp", w: 2, h: 1, dw: 0.69, lift: 2 },
  { id: "shelf_05", name: "곰돌이 책장", cat: "storage", price: 300, level: 1, img: "shelf_05.webp", w: 2, h: 1, dw: 0.69, lift: 2 },
  { id: "shelf_06", name: "별밤 책장", cat: "storage", price: 400, level: 2, img: "shelf_06.webp", w: 2, h: 1, dw: 0.69, lift: 2 },
  { id: "shelf_07", name: "토끼 책장", cat: "storage", price: 300, level: 1, img: "shelf_07.webp", w: 2, h: 1, dw: 0.70, lift: 3 },
  { id: "shelf_08", name: "공룡 책장", cat: "storage", price: 300, level: 1, img: "shelf_08.webp", w: 2, h: 1, dw: 0.70, lift: 3 },
  { id: "shelf_09", name: "성 책장", cat: "storage", price: 400, level: 2, img: "shelf_09.webp", w: 2, h: 1, dw: 0.71, lift: 3 },
  { id: "shelf_10", name: "딸기 케이크 책장", cat: "storage", price: 400, level: 2, img: "shelf_10.webp", w: 2, h: 1, dw: 0.70, lift: 2 },
  { id: "shelf_11", name: "고래 책장", cat: "storage", price: 400, level: 2, img: "shelf_11.webp", w: 2, h: 1, dw: 0.74, lift: 2 },
  { id: "shelf_12", name: "우주 로켓 책장", cat: "storage", price: 400, level: 2, img: "shelf_12.webp", w: 2, h: 1, dw: 0.71, lift: 2 },
  // 2026-12-20 가이드 모형(sheets/06·08·09)으로 그린 시트에서 자름. 그림 몸통 아래쪽 폭으로 축척을 재서 dw·lift 를 맞춤(서랍장 0.8×0.45×0.9, 어항 0.6×0.3×1.12, 큰 책장 1×0.35×1.8)
  { id: "dresser_01", name: "원목 서랍장", cat: "storage", price: 200, level: 0, img: "dresser_01.webp", w: 2, h: 1, dw: 0.65, lift: 3 },
  { id: "dresser_02", name: "하얀 서랍장", cat: "storage", price: 200, level: 0, img: "dresser_02.webp", w: 2, h: 1, dw: 0.65, lift: 3 },
  { id: "dresser_03", name: "무지개 서랍장", cat: "storage", price: 300, level: 1, img: "dresser_03.webp", w: 2, h: 1, dw: 0.65, lift: 3 },
  { id: "dresser_04", name: "새싹 서랍장", cat: "storage", price: 200, level: 0, img: "dresser_04.webp", w: 2, h: 1, dw: 0.66, lift: 3 },
  { id: "dresser_05", name: "곰돌이 서랍장", cat: "storage", price: 300, level: 1, img: "dresser_05.webp", w: 2, h: 1, dw: 0.65, lift: 2 },
  { id: "dresser_06", name: "별밤 서랍장", cat: "storage", price: 400, level: 2, img: "dresser_06.webp", w: 2, h: 1, dw: 0.65, lift: 2 },
  { id: "dresser_07", name: "토끼 서랍장", cat: "storage", price: 300, level: 1, img: "dresser_07.webp", w: 2, h: 1, dw: 0.65, lift: 3 },
  { id: "dresser_08", name: "공룡 서랍장", cat: "storage", price: 300, level: 1, img: "dresser_08.webp", w: 2, h: 1, dw: 0.65, lift: 3 },
  { id: "dresser_09", name: "성 서랍장", cat: "storage", price: 400, level: 2, img: "dresser_09.webp", w: 2, h: 1, dw: 0.66, lift: 3 },
  { id: "dresser_10", name: "딸기 케이크 서랍장", cat: "storage", price: 400, level: 2, img: "dresser_10.webp", w: 2, h: 1, dw: 0.66, lift: 3 },
  { id: "dresser_11", name: "고래 서랍장", cat: "storage", price: 400, level: 2, img: "dresser_11.webp", w: 2, h: 1, dw: 0.66, lift: 3 },
  { id: "dresser_12", name: "우주 로켓 서랍장", cat: "storage", price: 400, level: 2, img: "dresser_12.webp", w: 2, h: 1, dw: 0.65, lift: 3 },
  { id: "fishtank_01", name: "원목 어항", cat: "living", price: 250, level: 0, img: "fishtank_01.webp", w: 1, h: 1, dw: 0.48, lift: 3 },
  { id: "fishtank_02", name: "하얀 어항", cat: "living", price: 250, level: 0, img: "fishtank_02.webp", w: 1, h: 1, dw: 0.49, lift: 3 },
  { id: "fishtank_03", name: "보물상자 어항", cat: "living", price: 350, level: 1, img: "fishtank_03.webp", w: 1, h: 1, dw: 0.48, lift: 2 },
  { id: "fishtank_04", name: "수초 어항", cat: "living", price: 250, level: 0, img: "fishtank_04.webp", w: 1, h: 1, dw: 0.48, lift: 2 },
  { id: "fishtank_05", name: "모래성 어항", cat: "living", price: 350, level: 1, img: "fishtank_05.webp", w: 1, h: 1, dw: 0.48, lift: 2 },
  { id: "fishtank_06", name: "해파리 어항", cat: "living", price: 450, level: 2, img: "fishtank_06.webp", w: 1, h: 1, dw: 0.48, lift: 2 },
  { id: "fishtank_07", name: "거북이 어항", cat: "living", price: 250, level: 0, img: "fishtank_07.webp", w: 1, h: 1, dw: 0.49, lift: 3 },
  { id: "fishtank_08", name: "해마 어항", cat: "living", price: 350, level: 1, img: "fishtank_08.webp", w: 1, h: 1, dw: 0.49, lift: 3 },
  { id: "fishtank_09", name: "해적선 어항", cat: "living", price: 450, level: 2, img: "fishtank_09.webp", w: 1, h: 1, dw: 0.49, lift: 3 },
  { id: "fishtank_10", name: "조개 어항", cat: "living", price: 350, level: 1, img: "fishtank_10.webp", w: 1, h: 1, dw: 0.49, lift: 3 },
  { id: "fishtank_11", name: "고래 어항", cat: "living", price: 450, level: 2, img: "fishtank_11.webp", w: 1, h: 1, dw: 0.49, lift: 3 },
  { id: "fishtank_12", name: "흰동가리 어항", cat: "living", price: 450, level: 2, img: "fishtank_12.webp", w: 1, h: 1, dw: 0.49, lift: 3 },
  { id: "bigshelf_01", name: "원목 큰 책장", cat: "storage", price: 300, level: 0, img: "bigshelf_01.webp", w: 2, h: 1, dw: 0.72, lift: 4 },
  { id: "bigshelf_02", name: "하얀 큰 책장", cat: "storage", price: 300, level: 0, img: "bigshelf_02.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  { id: "bigshelf_03", name: "구름 큰 책장", cat: "storage", price: 400, level: 1, img: "bigshelf_03.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  { id: "bigshelf_04", name: "숲속 나무 큰 책장", cat: "storage", price: 300, level: 0, img: "bigshelf_04.webp", w: 2, h: 1, dw: 0.72, lift: 4 },
  { id: "bigshelf_05", name: "곰돌이 큰 책장", cat: "storage", price: 400, level: 1, img: "bigshelf_05.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  { id: "bigshelf_06", name: "별밤 큰 책장", cat: "storage", price: 500, level: 2, img: "bigshelf_06.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  { id: "bigshelf_07", name: "토끼 큰 책장", cat: "storage", price: 400, level: 1, img: "bigshelf_07.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  { id: "bigshelf_08", name: "공룡 큰 책장", cat: "storage", price: 400, level: 1, img: "bigshelf_08.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  { id: "bigshelf_09", name: "성 큰 책장", cat: "storage", price: 500, level: 2, img: "bigshelf_09.webp", w: 2, h: 1, dw: 0.72, lift: 4 },
  { id: "bigshelf_10", name: "딸기 케이크 큰 책장", cat: "storage", price: 500, level: 2, img: "bigshelf_10.webp", w: 2, h: 1, dw: 0.73, lift: 4 },
  { id: "bigshelf_11", name: "고래 큰 책장", cat: "storage", price: 500, level: 2, img: "bigshelf_11.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  { id: "bigshelf_12", name: "우주 로켓 큰 책장", cat: "storage", price: 500, level: 2, img: "bigshelf_12.webp", w: 2, h: 1, dw: 0.71, lift: 4 },
  // 2026-12-20 가이드 모형(sheets/10·12·13·15·33)으로 그린 시트에서 자름. 상자·싱크대·TV장은 몸통 아래 폭, 식탁·펫은 모형 축척으로 dw·lift 를 맞춤
  { id: "toybox_01", name: "해적 보물상자", cat: "storage", price: 250, level: 1, img: "toybox_01.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "toybox_02", name: "하트 장난감 상자", cat: "storage", price: 150, level: 0, img: "toybox_02.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "toybox_03", name: "구름 장난감 상자", cat: "storage", price: 250, level: 1, img: "toybox_03.webp", w: 1, h: 1, dw: 0.59, lift: 2 },
  { id: "toybox_04", name: "나뭇잎 장난감 상자", cat: "storage", price: 150, level: 0, img: "toybox_04.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "toybox_05", name: "곰돌이 장난감 상자", cat: "storage", price: 250, level: 1, img: "toybox_05.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "toybox_06", name: "별밤 장난감 상자", cat: "storage", price: 350, level: 2, img: "toybox_06.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "toybox_07", name: "토끼 장난감 상자", cat: "storage", price: 250, level: 1, img: "toybox_07.webp", w: 1, h: 1, dw: 0.59, lift: 2 },
  { id: "toybox_08", name: "공룡 장난감 상자", cat: "storage", price: 250, level: 1, img: "toybox_08.webp", w: 1, h: 1, dw: 0.59, lift: 2 },
  { id: "toybox_09", name: "성 장난감 상자", cat: "storage", price: 350, level: 2, img: "toybox_09.webp", w: 1, h: 1, dw: 0.59, lift: 2 },
  { id: "toybox_10", name: "딸기 장난감 상자", cat: "storage", price: 350, level: 2, img: "toybox_10.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "toybox_11", name: "고래 장난감 상자", cat: "storage", price: 350, level: 2, img: "toybox_11.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "toybox_12", name: "우주 로켓 장난감 상자", cat: "storage", price: 350, level: 2, img: "toybox_12.webp", w: 1, h: 1, dw: 0.58, lift: 2 },
  { id: "kitchen_01", name: "원목 싱크대", cat: "living", price: 300, level: 0, img: "kitchen_01.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_02", name: "민트 싱크대", cat: "living", price: 300, level: 0, img: "kitchen_02.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_03", name: "분홍 싱크대", cat: "living", price: 400, level: 1, img: "kitchen_03.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_04", name: "올리브 싱크대", cat: "living", price: 300, level: 0, img: "kitchen_04.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_05", name: "노랑 싱크대", cat: "living", price: 400, level: 1, img: "kitchen_05.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_06", name: "하늘 싱크대", cat: "living", price: 400, level: 1, img: "kitchen_06.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_07", name: "호두나무 싱크대", cat: "living", price: 400, level: 1, img: "kitchen_07.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_08", name: "빨간 체크 싱크대", cat: "living", price: 500, level: 2, img: "kitchen_08.webp", w: 2, h: 1, dw: 0.94, lift: 3 },
  { id: "kitchen_09", name: "라벤더 싱크대", cat: "living", price: 500, level: 2, img: "kitchen_09.webp", w: 2, h: 1, dw: 0.95, lift: 3 },
  { id: "kitchen_10", name: "체크 커튼 싱크대", cat: "living", price: 500, level: 2, img: "kitchen_10.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_11", name: "남색 싱크대", cat: "living", price: 500, level: 2, img: "kitchen_11.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "kitchen_12", name: "무지개 싱크대", cat: "living", price: 500, level: 2, img: "kitchen_12.webp", w: 2, h: 1, dw: 0.96, lift: 3 },
  { id: "dining_01", name: "원목 식탁", cat: "living", price: 250, level: 0, img: "dining_01.webp", w: 3, h: 2, dw: 1.23, lift: 2 },
  { id: "dining_02", name: "하얀 식탁", cat: "living", price: 250, level: 0, img: "dining_02.webp", w: 3, h: 2, dw: 1.23, lift: 2 },
  { id: "dining_03", name: "호두나무 식탁", cat: "living", price: 350, level: 1, img: "dining_03.webp", w: 3, h: 2, dw: 1.23, lift: 2 },
  { id: "dining_04", name: "민트 식탁", cat: "living", price: 250, level: 0, img: "dining_04.webp", w: 3, h: 2, dw: 1.23, lift: 2 },
  { id: "dining_05", name: "분홍 꽃 식탁보 식탁", cat: "living", price: 350, level: 1, img: "dining_05.webp", w: 3, h: 2, dw: 1.32, lift: 2 },
  { id: "dining_06", name: "노란 체크 식탁보 식탁", cat: "living", price: 350, level: 1, img: "dining_06.webp", w: 3, h: 2, dw: 1.33, lift: 2 },
  { id: "dining_07", name: "하늘 식탁", cat: "living", price: 250, level: 0, img: "dining_07.webp", w: 3, h: 2, dw: 1.25, lift: 2 },
  { id: "dining_08", name: "라벤더 식탁", cat: "living", price: 350, level: 1, img: "dining_08.webp", w: 3, h: 2, dw: 1.26, lift: 2 },
  { id: "dining_09", name: "시골 통나무 식탁", cat: "living", price: 350, level: 1, img: "dining_09.webp", w: 3, h: 2, dw: 1.33, lift: 4 },
  { id: "dining_10", name: "덩굴무늬 식탁", cat: "living", price: 450, level: 2, img: "dining_10.webp", w: 3, h: 2, dw: 1.26, lift: 2 },
  { id: "dining_11", name: "빨간 물방울 식탁", cat: "living", price: 450, level: 2, img: "dining_11.webp", w: 3, h: 2, dw: 1.26, lift: 3 },
  { id: "dining_12", name: "레이스 식탁보 식탁", cat: "living", price: 450, level: 2, img: "dining_12.webp", w: 3, h: 2, dw: 1.33, lift: 4 },
  { id: "tvstand_01", name: "원목 TV장", cat: "living", price: 300, level: 0, img: "tvstand_01.webp", w: 3, h: 1, dw: 1.04, lift: 3 },
  { id: "tvstand_02", name: "하얀 TV장", cat: "living", price: 300, level: 0, img: "tvstand_02.webp", w: 3, h: 1, dw: 1.05, lift: 3 },
  { id: "tvstand_03", name: "호두나무 TV장", cat: "living", price: 400, level: 1, img: "tvstand_03.webp", w: 3, h: 1, dw: 1.02, lift: 3 },
  { id: "tvstand_04", name: "분홍 TV장", cat: "living", price: 400, level: 1, img: "tvstand_04.webp", w: 3, h: 1, dw: 1.02, lift: 3 },
  { id: "tvstand_05", name: "민트 TV장", cat: "living", price: 300, level: 0, img: "tvstand_05.webp", w: 3, h: 1, dw: 1.03, lift: 3 },
  { id: "tvstand_06", name: "하늘 TV장", cat: "living", price: 400, level: 1, img: "tvstand_06.webp", w: 3, h: 1, dw: 1.02, lift: 3 },
  { id: "tvstand_07", name: "주황 서랍 TV장", cat: "living", price: 400, level: 1, img: "tvstand_07.webp", w: 3, h: 1, dw: 0.98, lift: 3 },
  { id: "tvstand_08", name: "라벤더 TV장", cat: "living", price: 400, level: 1, img: "tvstand_08.webp", w: 3, h: 1, dw: 0.99, lift: 3 },
  { id: "tvstand_09", name: "노랑 TV장", cat: "living", price: 400, level: 1, img: "tvstand_09.webp", w: 3, h: 1, dw: 1.00, lift: 3 },
  { id: "tvstand_10", name: "별밤 TV장", cat: "living", price: 500, level: 2, img: "tvstand_10.webp", w: 3, h: 1, dw: 1.00, lift: 3 },
  { id: "tvstand_11", name: "라탄 TV장", cat: "living", price: 500, level: 2, img: "tvstand_11.webp", w: 3, h: 1, dw: 0.99, lift: 3 },
  { id: "tvstand_12", name: "빨강 TV장", cat: "living", price: 500, level: 2, img: "tvstand_12.webp", w: 3, h: 1, dw: 1.00, lift: 3 },
  { id: "pet_01", name: "강아지", cat: "pet", price: 400, level: 1, img: "pet_01.webp", w: 1, h: 1, dw: 0.35, lift: 1 },
  { id: "pet_02", name: "고양이", cat: "pet", price: 400, level: 1, img: "pet_02.webp", w: 1, h: 1, dw: 0.32, lift: 1 },
  { id: "pet_03", name: "토끼", cat: "pet", price: 400, level: 1, img: "pet_03.webp", w: 1, h: 1, dw: 0.32, lift: 1 },
  { id: "pet_04", name: "햄스터", cat: "pet", price: 400, level: 1, img: "pet_04.webp", w: 1, h: 1, dw: 0.34, lift: 1 },
  { id: "pet_05", name: "거북이", cat: "pet", price: 400, level: 1, img: "pet_05.webp", w: 1, h: 1, dw: 0.37, lift: 1 },
  { id: "pet_06", name: "앵무새", cat: "pet", price: 500, level: 2, img: "pet_06.webp", w: 1, h: 1, dw: 0.33, lift: 1 },
  { id: "pet_07", name: "여우", cat: "pet", price: 600, level: 3, img: "pet_07.webp", w: 1, h: 1, dw: 0.36, lift: 1 },
  { id: "pet_08", name: "펭귄", cat: "pet", price: 500, level: 2, img: "pet_08.webp", w: 1, h: 1, dw: 0.31, lift: 1 },
  { id: "pet_09", name: "고슴도치", cat: "pet", price: 500, level: 2, img: "pet_09.webp", w: 1, h: 1, dw: 0.35, lift: 1 },
  { id: "pet_10", name: "병아리", cat: "pet", price: 400, level: 1, img: "pet_10.webp", w: 1, h: 1, dw: 0.32, lift: 1 },
  { id: "pet_11", name: "웰시코기", cat: "pet", price: 500, level: 2, img: "pet_11.webp", w: 1, h: 1, dw: 0.35, lift: 1 },
  { id: "pet_12", name: "검은 고양이", cat: "pet", price: 500, level: 2, img: "pet_12.webp", w: 1, h: 1, dw: 0.35, lift: 1 },
  { id: "pet_13", name: "비둘기", cat: "pet", price: 500, level: 2, img: "pet_13.webp", w: 1, h: 1, dw: 0.34, lift: 1 },
  { id: "pet_14", name: "도마뱀", cat: "pet", price: 500, level: 2, img: "pet_14.webp", w: 1, h: 1, dw: 0.36, lift: 1 },
  { id: "pet_15", name: "아기 공룡", cat: "pet", price: 800, level: 4, img: "pet_15.webp", w: 1, h: 1, dw: 0.38, lift: 1 },
  { id: "pet_16", name: "조랑말", cat: "pet", price: 600, level: 3, img: "pet_16.webp", w: 1, h: 1, dw: 0.37, lift: 1 },
  { id: "pet_17", name: "아기 곰", cat: "pet", price: 600, level: 3, img: "pet_17.webp", w: 1, h: 1, dw: 0.35, lift: 1 },
  { id: "pet_18", name: "아기 젖소", cat: "pet", price: 600, level: 3, img: "pet_18.webp", w: 1, h: 1, dw: 0.38, lift: 1 },
  { id: "wall_basic", name: "기본 벽지", cat: "wallpaper", price: 0, level: 0, img: "wall.webp", starter: 1 },
  { id: "floor_basic", name: "기본 나무 바닥", cat: "flooring", price: 0, level: 0, img: "floor.webp", starter: 1 },
  { id: "outfit_basic", name: "기본 캐릭터", cat: "outfit", price: 0, level: 0, img: "avatar.webp", starter: 1 },
  { id: "avatar_girl", name: "갈색 단발머리", cat: "hair", price: 0, level: 0, img: "avatar_girl.webp", starter: 1 },
  { id: "avatar_boy", name: "까만 짧은 머리", cat: "hair", price: 0, level: 0, img: "avatar_boy.webp", starter: 1 },
  // 캐릭터 그림은 모두 높이 680px 틀, 발이 아래 끝 (room.js 가 이 틀로 크기를 맞춤). g = 단발 여자, b = 짧은 머리 남자
  { id: "hair_g01", name: "머리띠 긴 생머리", cat: "hair", price: 150, level: 0, img: "hair_g01.webp" },
  { id: "hair_g02", name: "양갈래 머리", cat: "hair", price: 150, level: 0, img: "hair_g02.webp" },
  { id: "hair_g03", name: "리본 포니테일", cat: "hair", price: 150, level: 0, img: "hair_g03.webp" },
  { id: "hair_g04", name: "똥머리", cat: "hair", price: 150, level: 0, img: "hair_g04.webp" },
  { id: "hair_g05", name: "핀 꽂은 단발", cat: "hair", price: 150, level: 0, img: "hair_g05.webp" },
  { id: "hair_g06", name: "긴 웨이브 머리", cat: "hair", price: 150, level: 0, img: "hair_g06.webp" },
  { id: "hair_b01", name: "바가지 머리", cat: "hair", price: 150, level: 0, img: "hair_b01.webp" },
  { id: "hair_b02", name: "곱슬머리", cat: "hair", price: 150, level: 0, img: "hair_b02.webp" },
  { id: "hair_b03", name: "짧은 스포츠머리", cat: "hair", price: 150, level: 0, img: "hair_b03.webp" },
  { id: "hair_b04", name: "삐죽 머리", cat: "hair", price: 150, level: 0, img: "hair_b04.webp" },
  { id: "hair_b05", name: "옆가르마 머리", cat: "hair", price: 150, level: 0, img: "hair_b05.webp" },
  { id: "hair_b06", name: "부스스한 머리", cat: "hair", price: 150, level: 0, img: "hair_b06.webp" },
  { id: "outfit_g01", name: "별무늬 잠옷", cat: "outfit", price: 250, level: 0, img: "outfit_g01.webp" },
  { id: "outfit_g02", name: "노란 비옷", cat: "outfit", price: 250, level: 0, img: "outfit_g02.webp" },
  { id: "outfit_g03", name: "공주 드레스", cat: "outfit", price: 400, level: 1, img: "outfit_g03.webp" },
  { id: "outfit_g04", name: "치마 교복", cat: "outfit", price: 250, level: 0, img: "outfit_g04.webp" },
  { id: "outfit_g05", name: "여름 원피스", cat: "outfit", price: 250, level: 0, img: "outfit_g05.webp" },
  { id: "outfit_g06", name: "분홍 겨울 외투", cat: "outfit", price: 300, level: 0, img: "outfit_g06.webp" },
  { id: "outfit_g07", name: "우주복 (단발)", cat: "outfit", price: 400, level: 1, img: "outfit_g07.webp" },
  { id: "outfit_b01", name: "달무늬 잠옷", cat: "outfit", price: 250, level: 0, img: "outfit_b01.webp" },
  { id: "outfit_b02", name: "파란 비옷", cat: "outfit", price: 250, level: 0, img: "outfit_b02.webp" },
  { id: "outfit_b03", name: "기사 옷", cat: "outfit", price: 400, level: 1, img: "outfit_b03.webp" },
  { id: "outfit_b04", name: "바지 교복", cat: "outfit", price: 250, level: 0, img: "outfit_b04.webp" },
  { id: "outfit_b05", name: "축구복", cat: "outfit", price: 250, level: 0, img: "outfit_b05.webp" },
  { id: "outfit_b06", name: "우주복 (짧은 머리)", cat: "outfit", price: 400, level: 1, img: "outfit_b06.webp" },
  { id: "outfit_b07", name: "분홍 겨울 외투 (짧은 머리)", cat: "outfit", price: 300, level: 0, img: "outfit_b07.webp" },
];
// 방 크기: [읽은 책 수, 한 변 칸 수]. 읽은 책 = 10문제 이상·정답률 60% 이상 (points.js readBooks, POLICY.roomSizes 와 처음 값이 같음)
export const DEFAULT_SIZES = [[0, 6], [10, 7], [30, 8], [50, 9], [75, 10], [100, 11], [140, 12]];
// 되팔 때 돌려주는 비율 (산 값 × 비율, 내림)
export const DEFAULT_SELL_RATE = 0.5;
// 캐릭터 한 명 더 데려오는 값(P). 방이 한 칸 넓어질 때마다 2명씩 더 데려올 수 있다 (처음 6×6 방은 1명)
export const DEFAULT_CHAR_PRICE = 300;
// 처음 방(6×6)은 1명 — 방 크기를 4×4→6×6으로 키운 뒤에도 단계마다 데려올 수 있는 수는 예전과 같게
export const charLimit = (n) => 1 + 2 * Math.max(0, n - 6);
export const MAX_ROOM = 12;

export function normConfig(d) {
  const items = Array.isArray(d && d.items) && d.items.length ? d.items : DEFAULT_ITEMS;
  const sizes = Array.isArray(d && d.sizes) && d.sizes.length ? d.sizes.map((x) => Array.isArray(x) ? x : [x.need, x.size]) : DEFAULT_SIZES;
  const sellRate = d && typeof d.sellRate === "number" ? d.sellRate : DEFAULT_SELL_RATE;
  const charPrice = d && typeof d.charPrice === "number" ? d.charPrice : DEFAULT_CHAR_PRICE;
  return { items: items.map((x) => ({ ...x })), sizes: sizes.map((x) => [Number(x[0]) || 0, Math.min(MAX_ROOM, Number(x[1]) || 6)]).sort((a, b) => a[0] - b[0]), sellRate, charPrice, updatedAt: (d && d.updatedAt) || 0 };
}
export const sellPrice = (it, rate) => Math.floor((it.price || 0) * rate);
// Firestore 에는 sizes 를 [[0,4],...] 로 못 넣어서(배열 안 배열) {need,size} 로 바꿔 저장
export const sizesForDb = (sizes) => sizes.map(([need, size]) => ({ need, size }));
// 기본 벽지·바닥·옷 id (작은 분류의 첫 starter)
export const defaultOf = (items, cat) => (items.find((x) => x.cat === cat && x.starter) || items.find((x) => x.cat === cat) || {}).id;
