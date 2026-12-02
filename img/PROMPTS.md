# 책자람 홈 화면 그림 — GPT 이미지 프롬프트

그림을 만들면 아래 파일 이름으로 이 폴더(`img/`)에 넣어 주세요. PNG로 줘도 Claude가 webp로 바꿉니다.
파일이 없는 동안에는 사이트가 하늘·풀밭 색 배경과 이름 첫 글자 동그라미로 대신 보여 줍니다.

| 파일 | 쓰는 곳 | 크기 |
|---|---|---|
| hero-1~3 (적용 완료 → hero-N.webp) | 홈 맨 위 큰 그림 (9초마다 천천히 바뀜) | 가로 2048 × 세로 768 |
| avatar 12장 (적용 완료 → avatar/avatar_NN.webp) | 로그인할 때 고르는 캐릭터 | 256 × 256 |
| icon-popular.png, icon-new.png, icon-pick.png | 홈 책 줄 제목 앞 아이콘 (인기·신규·추천) | 512 × 512, 투명 배경 |

## 공통 규칙 (세 장 모두)

- 화면 왼쪽 위 60%에는 큰 제목 글자와 검색창이, 오른쪽 30%에는 흰 프로필 카드가 올라갑니다. 그래서 중요한 그림은 가운데 아래쪽에 두고, 왼쪽 위와 오른쪽은 하늘·나무처럼 단순하게 둡니다.
- 펼쳐진 책이 꼭 들어갑니다 (가운데 아래).
- 그림 안에 글자, 로고, 사람 얼굴 클로즈업은 넣지 않습니다.

## hero-1 — 동화 성 (시안과 같은 분위기)

```
Wide children's picture-book illustration, 2400x900, bright and cheerful, soft cel shading. A big open book lies on fresh green grass at the bottom center; from its pages a winding yellow path rises over rolling green hills to a pastel fairy-tale castle with purple cone roofs and small pink flags, sitting in the upper center. Clear blue sky with a few fluffy white clouds, tiny golden sparkles floating above the book, round leafy trees framing the left and right edges, small yellow flowers in the foreground grass. Keep the upper-left and the right third simple (sky and trees) so text and a card can sit on top. No text, no letters, no logos, no people. Color palette: deep green #1F5D3A, sprout green #6AAE4E, sunshine yellow #F7C948, warm cream #FFF7E6, sky blue.
```

## hero-2 — 바닷속 모험

```
Wide children's picture-book illustration, 2400x900, bright and cheerful, soft cel shading. A big open book rests on a sandy seabed at the bottom center; from its pages rise bubbles, small friendly fish, a sea turtle and swaying seaweed, as if the story is coming alive underwater. Sunlight rays shine down through clear turquoise water, a small coral reef with pastel colors in the middle distance, gentle light patterns on the sand. Keep the upper-left and the right third calm (open blue water) so text and a card can sit on top. No text, no letters, no logos, no people. Color palette: turquoise and sky blue with accents of deep green #1F5D3A, sprout green #6AAE4E, sunshine yellow #F7C948, warm cream #FFF7E6.
```

## hero-3 — 별밤 하늘 여행

```
Wide children's picture-book illustration, 2400x900, bright and cheerful even at night, soft cel shading. A big open book glows softly on a grassy hilltop at the bottom center; from its pages a ribbon of golden stars and a few small paper boats and a hot-air balloon float up into a deep blue twilight sky with a friendly crescent moon and twinkling stars. Silhouettes of round trees and a tiny cozy village with warm lit windows in the distance. Keep the upper-left and the right third simple (sky) so text and a card can sit on top. No text, no letters, no logos, no people. Color palette: twilight blue and lavender with deep green #1F5D3A, sprout green #6AAE4E, sunshine yellow #F7C948, warm cream #FFF7E6.
```

## avatar-1 ~ avatar-4 — 프로필 캐릭터

네 장 모두 같은 그림체로 맞추기 위해, 아래 공통 문장 뒤에 캐릭터 설명을 붙여 한 장씩 만듭니다.

공통:

```
Cute children's app profile avatar, 512x512, round composition centered in the frame (it will be cropped to a circle), head and shoulders, big friendly eyes, gentle smile, soft cel shading, clean thick outlines, plain light cream background #FFF7E6, no text. Style of a warm Korean children's picture book.
```

- avatar-1: `A boy of about 9 with short brown hair, wearing a green t-shirt.`
- avatar-2: `A girl of about 9 with shoulder-length black hair and a small yellow hair clip, wearing a pink top.`
- avatar-3: `A small white bunny with long ears, wearing tiny round glasses and holding a little book.`
- avatar-4: `A small brown bear cub wearing a green scarf, holding a little book.`

## 책 줄 아이콘 3장 (icon-popular, icon-new, icon-pick)

세 장의 그림체가 같아지도록 공통 문장 뒤에 아이콘 설명을 붙여 한 장씩 만듭니다.

공통:

```
Single cute icon for a Korean children's reading app, 512x512, transparent background, centered with small padding, chunky rounded shapes, thick dark green outline (#1F5D3A), soft cel shading with one small highlight, glossy sticker-like look, no text, no letters, no shadow on the background. Same friendly style as a children's picture book.
```

- icon-popular (인기 도서): `A bright orange-red flame with a happy little face, with a tiny open book glowing at its base.`
- icon-new (신규 도서): `A shiny sunshine-yellow star burst (#F7C948) with two small sparkles beside it, sitting on top of a small closed green book.`
- icon-pick (추천 도서): `A cheerful green thumbs-up hand (#6AAE4E) holding a small red heart, with a tiny book under it.`

## 도서 상세·문제 설정·문제 풀기 아이콘 8장 (ic-*.png)

512 × 512, 투명 배경. 같은 그림체가 되도록 공통 문장 뒤에 설명을 붙여 한 장씩 만듭니다.
화면에서는 작게(22~40px) 쓰이므로 모양이 단순하고 굵어야 잘 보입니다.

공통:

```
Single simple icon for a Korean children's reading app, 512x512, transparent background, centered with small padding. Bold, simple, rounded shapes that stay readable at 24px. Flat fill in deep green (#1F5D3A) with small sprout-green (#6AAE4E) and sunshine-yellow (#F7C948) accents, no outline clutter, no gradients, no text, no letters, no shadow.
```

- ic-settings (책 제목 옆 설정 버튼): `A rounded gear (cog) with a tiny green leaf sprouting from its center.`
- ic-author (지은이): `A pencil writing a small curved line.`
- ic-publisher (출판사): `A small neat stack of three books.`
- ic-level (읽기 수준): `Three rising rounded bars like a signal meter, the tallest bar yellow.`
- ic-intro (책 소개·차례): `An open book seen from the front.`
- ic-count (문제 개수): `A clipboard with a checklist of three lines and a check mark.`
- ic-range (출제 범위): `An open book with a yellow bookmark ribbon.`
- ic-question (문제 앞 물음표): `A round green speech bubble with a bold white question mark inside.`

## 도서목록 설정 창 아이콘 2장 (ic-grade.png, ic-lang.png)

위 "도서 상세·문제 설정·문제 풀기 아이콘"의 공통 문장 뒤에 아래 설명을 붙여 한 장씩 만듭니다. 파일을 `img/`에 넣으면 설정 창의 "학년"·"언어" 제목 앞에 바로 나옵니다 (없으면 글자만 보입니다).

- ic-grade (학년): `A small school backpack with a tiny sprout leaf on its front pocket.`
- ic-lang (언어): `Two overlapping rounded speech bubbles, the front one green and the back one yellow, with no letters inside.`

## 내 책장 · 즐겨찾기 그림 4장

### 줄 제목 아이콘 2장 (icon-fav.png, icon-read.png)

홈의 "인기 도서·신규 도서·추천 도서" 아이콘(icon-popular 등)과 같은 그림체입니다. 그때 쓴 공통 문장 뒤에 설명을 붙여 한 장씩 만듭니다.

- icon-fav (즐겨찾기): `A plump red heart with a happy little face, hugging a small green book.`
- icon-read (읽은 책): `A neat stack of three colorful books with a big green check mark badge on top.`

### 표지 위 즐겨찾기 버튼 2장 (fav-add.png, fav-on.png)

책 표지 오른쪽 위에 30~42px로 작게 올라가는 동그란 버튼입니다. 어떤 표지 위에서도 잘 보이도록 단순하고 또렷하게 만듭니다. 두 장은 크기·테두리 두께가 똑같아야 합니다.

```
Single round button icon for a Korean children's reading app, 512x512, transparent background, the circle fills the whole canvas with a tiny margin. Flat, bold, simple shapes that stay readable at 30px, thick deep green (#1F5D3A) circle border, no text, no letters, no shadow, no gradients.
```

- fav-add (아직 안 넣음): `White circle with a thick deep green plus sign in the center.`
- fav-on (즐겨찾기 됨): `Deep green (#1F5D3A) filled circle with a sunshine-yellow (#F7C948) heart in the center.`
