# 책자람 홈 화면 그림 — GPT 이미지 프롬프트

그림을 만들면 아래 파일 이름으로 이 폴더(`img/`)에 넣어 주세요. PNG로 줘도 Claude가 webp로 바꿉니다.
파일이 없는 동안에는 사이트가 하늘·풀밭 색 배경과 이름 첫 글자 동그라미로 대신 보여 줍니다.

| 파일 | 쓰는 곳 | 크기 |
|---|---|---|
| hero-1.png, hero-2.png, hero-3.png | 홈 맨 위 큰 그림 (9초마다 천천히 바뀜) | 가로 2400 × 세로 900 |
| avatar-1.png ~ avatar-4.png | 로그인할 때 고르는 캐릭터 | 512 × 512 |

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
