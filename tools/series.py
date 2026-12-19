"""시리즈·주제 묶음 (build_seo.py 가 불러 쓴다).

책 제목·지은이·출판사로 자동으로 묶는다. 새 책이 올라오면 규칙에 맞는 묶음에 저절로 들어간다.
소개 문구는 책 내용(줄거리)을 지어내지 않고, 확인된 정보(지은이·출판사·권수)와 읽는 방법만 쓴다.
책이 MIN_BOOKS 권보다 적은 묶음은 페이지를 만들지 않는다(빈 페이지 방지).
"""
import re

MIN_BOOKS = 3

# kind: series(시리즈) / theme(주제 모음). match(b) 가 True 인 책이 들어간다.
GROUPS = [
 {"slug": "tteokjip", "kind": "series", "name": "떡집 시리즈",
  "match": lambda b: "김리리" in b["author"] and re.search(r"떡\s?집", b["title"]),
  "intro": "김리리 작가가 쓰고 김이랑 작가가 그린 떡집 시리즈는 떡집을 무대로 한 초등 창작동화예요. 권마다 다른 떡집과 주인공이 나와서 어느 권부터 읽어도 괜찮아요.",
  "tip": "한 권을 다 읽으면 다른 떡집 이야기와 무엇이 같고 다른지 이야기해 보세요. 시리즈를 이어 읽으면 책 읽는 습관을 붙이기 좋아요."},
 {"slug": "franny", "kind": "series", "name": "엽기과학자 프래니 시리즈",
  "match": lambda b: "프래니" in b["title"],
  "intro": "짐 벤튼 작가의 엽기과학자 프래니 시리즈(사파리)는 실험을 좋아하는 꼬마 과학자 프래니가 나오는 초등 창작동화예요. 번호 순서대로 읽으면 좋지만, 권마다 이야기가 따로 끝나요.",
  "tip": "프래니의 실험이 왜 문제를 일으켰는지, 어떻게 해결했는지 한 줄로 정리해 보세요. 원인과 결과를 생각하는 연습이 돼요."},
 {"slug": "gaenyang", "kind": "series", "name": "개냥이 수사대 시리즈",
  "match": lambda b: "개냥이 수사대" in b["title"],
  "intro": "이승민 글, 하민석 그림의 개냥이 수사대 시리즈(위즈덤하우스)는 사건을 풀어 가는 수사 이야기예요. 저학년이 추리 동화를 처음 읽기에 알맞아요.",
  "tip": "다 읽은 뒤 범인이나 해결의 실마리가 처음 나온 장면을 찾아보세요. 앞뒤 내용을 연결하는 힘이 자라요."},
 {"slug": "moomin", "kind": "series", "name": "무민 시리즈",
  "match": lambda b: "무민" in b["title"] and "얀손" in b["author"],
  "intro": "핀란드 작가 토베 얀손의 무민 이야기를 어린이 눈높이에 맞게 옮긴 책들이에요(어린이작가정신). 무민 가족과 친구들이 함께 모험을 떠나요.",
  "tip": "여러 권을 읽었다면 가장 좋아하는 등장인물을 골라 그 친구의 성격을 세 단어로 말해 보세요."},
 {"slug": "muin-gage", "kind": "series", "name": "이상한 무인 가게 시리즈",
  "match": lambda b: b["title"].startswith("이상한 무인"),
  "intro": "서아람 글, 안병현 그림의 '이상한 무인' 시리즈는 주인이 없는 무인 가게를 배경으로 한 초등 창작동화예요. 문구점, 편의점, 빵집 등 권마다 다른 가게가 나와요.",
  "tip": "내가 무인 가게를 연다면 무엇을 팔고 어떤 규칙을 정할지 써 보세요. 이야기 속 규칙과 비교하면 재미있어요."},
 {"slug": "cheoeum-hanguksa", "kind": "series", "name": "처음 한국사 시리즈", "nonfiction": True,
  "match": lambda b: b["title"].startswith("처음 한국사"),
  "intro": "김정호·이희근 글, 한용욱 그림의 처음 한국사(주니어RHK)는 선사 시대부터 대한민국까지 우리 역사를 차례로 다룬 초등 한국사 입문서예요.",
  "tip": "한 권을 읽을 때마다 그 시대에 있었던 일 세 가지를 연표에 적어 보세요. 권이 쌓이면 나만의 한국사 연표가 완성돼요."},
 {"slug": "naemeotdaero", "kind": "series", "name": "내 멋대로 뽑기 시리즈",
  "match": lambda b: re.match(r"내\s?멋대로", b["title"]) and "최은옥" in b["author"],
  "intro": "최은옥 글, 김무연 그림의 내 멋대로 뽑기 시리즈(주니어김영사)는 무언가를 '내 멋대로' 뽑는 상상에서 시작하는 저학년 창작동화예요.",
  "tip": "나라면 무엇을 내 멋대로 뽑고 싶은지, 그러면 어떤 일이 생길지 상상해서 이야기해 보세요."},
 {"slug": "miyaong", "kind": "series", "name": "미야옹 마음 분식점 시리즈",
  "match": lambda b: "미야옹 마음 분식점" in b["title"],
  "intro": "주미 글, 안병현 그림의 미야옹 마음 분식점 시리즈는 분식점을 배경으로 마음을 다루는 저학년 창작동화예요.",
  "tip": "등장인물이 어떤 마음이었는지, 그 마음이 어떻게 바뀌었는지 이야기해 보세요."},
 {"slug": "patbingsu", "kind": "series", "name": "팥빙수 눈사람 펑펑 시리즈",
  "match": lambda b: "팥빙수 눈사람" in b["title"],
  "intro": "나은 글, 보람 그림의 팥빙수 눈사람 펑펑 시리즈(창비)는 저학년이 혼자 읽기 좋은 짧은 창작동화예요.",
  "tip": "권 번호 순서대로 읽고, 앞 권에서 있었던 일이 다음 권에 어떻게 이어지는지 찾아보세요."},
 {"slug": "chaek-meongneun-yeou", "kind": "series", "name": "책 먹는 여우 시리즈",
  "match": lambda b: re.search(r"책\s?먹는\s?여우", b["title"]),
  "intro": "프란치스카 비어만 글·그림의 책 먹는 여우 이야기(주니어김영사)예요. 계절마다 다른 이야기가 나와요.",
  "tip": "계절별 이야기를 읽고 각 계절에 어울리는 장면을 하나씩 그려 보세요."},
 {"slug": "sarajin-nal", "kind": "series", "name": "고정욱 '사라진 날' 이야기",
  "match": lambda b: b["title"].endswith("사라진 날") and "고정욱" in b["author"],
  "intro": "고정욱 작가가 쓴 '○○이 사라진 날' 이야기들(한솔수북)이에요. 늘 곁에 있던 것이 사라지면 어떻게 될지 생각해 보게 하는 저학년 동화예요.",
  "tip": "책을 읽고 '내 곁에서 ○○이 사라진다면?'을 주제로 짧은 글을 써 보세요."},
 {"slug": "world-classics", "kind": "theme", "name": "초등 세계 명작",
  "match": lambda b: (b["publisher"].replace(" ", "") == "은하수미디어" and b["title"] not in BIOGRAPHY and b["title"] != "사씨남정기")
                     or b["title"] in ("정글북", "행복한 왕자"),
  "intro": "어린이가 읽기 쉽게 다시 쓴 세계 명작이에요. 명작을 처음 만나는 초등학생이 줄거리를 따라가며 인물과 사건을 이해하는 데 도움이 돼요.",
  "tip": "명작은 인물의 선택이 이야기를 바꿔요. 주인공이 내린 중요한 선택 하나를 고르고, 나라면 어떻게 했을지 이야기해 보세요."},
 {"slug": "biography", "kind": "theme", "name": "초등 위인전·인물 이야기", "nonfiction": True,
  "match": lambda b: b["title"] in BIOGRAPHY,
  "intro": "실제로 살았던 인물의 삶을 어린이 눈높이로 담은 책이에요. 인물이 어떤 어려움을 어떻게 이겨 냈는지 따라가며 읽어 보세요.",
  "tip": "인물의 삶에서 가장 중요한 순간 세 가지를 시간 순서대로 적고, 본받고 싶은 점을 한 줄로 써 보세요."},
]

BIOGRAPHY = {"나이팅게일", "반고흐", "베토벤", "안네의 일기"}
# 지식책: 독후활동을 '새로 알게 된 것' 중심으로 안내한다
NONFICTION_TITLES = {"블랙홀이 땅콩만 하다고?", "고래를 삼킨 바다 쓰레기"}


def groups_of(b):
    return [g for g in GROUPS if g["match"](b)]


def is_nonfiction(b):
    return b["title"] in NONFICTION_TITLES or any(g.get("nonfiction") for g in groups_of(b))


def series_no(title):
    """제목 속 권 번호(정렬용). 없으면 0."""
    m = re.search(r"(\d+)", title)
    return int(m.group(1)) if m else 0
