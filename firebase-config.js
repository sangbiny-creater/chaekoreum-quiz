// 책자람 Firebase 연결 정보 — BROWN CRAB 전용 프로젝트 brown-crab-chaekoreum (주인 browncrab0213, 다른 게임과 따로)
//  공개돼도 괜찮은 값이에요. 누가 무엇을 읽고 쓸지는 firestore.rules 가 막아요. 비밀 키(서비스 계정 등)는 절대 넣지 않기.
//  프로젝트를 만들기 전에는 null → 사이트는 로그인 없이 그대로 동작하고, 로그인 버튼은 '준비 중'으로 보여요.
//  localhost 에서 열면 이 값과 상관없이 로컬 에뮬레이터(demo-chaekoreum)에 붙어요.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCE5KE9wdjIykwjWi2mORyetPG7jhUAY_s",
  authDomain: "book.brown-crab.com",
  projectId: "brown-crab-chaekoreum",
  storageBucket: "brown-crab-chaekoreum.firebasestorage.app",
  messagingSenderId: "351517091820",
  appId: "1:351517091820:web:3c0f080c41f36ddbe182c9",
};
// authDomain 을 사이트 주소로: 로그인 도우미 파일(__/auth/handler.html 등)을 이 사이트에 직접 올려 둠.
//  그래야 사파리·카카오톡 안 브라우저 등에서 '페이지 넘겨서 로그인'이 막히지 않음 (도메인이 달라 저장소가 막히는 문제).
//  도우미 파일 새로 받기: curl https://brown-crab-chaekoreum.firebaseapp.com/__/auth/{handler,handler.js,experiments.js,iframe,iframe.js}
//  구글 클라우드 콘솔 → 사용자 인증 정보 → 웹 클라이언트의 '승인된 리디렉션 URI'에 https://book.brown-crab.com/__/auth/handler 가 있어야 함.
