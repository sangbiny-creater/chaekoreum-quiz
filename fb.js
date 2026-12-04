// 책자람 Firebase 연결 (사이트 · 백오피스 공용)
//  localhost 에서 열면 로컬 에뮬레이터(Auth 9099 · Firestore 8086)에 붙는다 — 실제 서버 데이터는 건드리지 않음.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, GoogleAuthProvider, EmailAuthProvider,
  signInWithPopup, signInWithRedirect, getRedirectResult, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, updatePassword, reauthenticateWithCredential, reauthenticateWithPopup,
  deleteUser, signOut, reload,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc,
  collection, query, orderBy, limit, writeBatch, serverTimestamp, deleteField, startAfter, where,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { FIREBASE_CONFIG } from "./firebase-config.js?v=20261204c";

export const EMULATOR = ["localhost", "127.0.0.1"].includes(location.hostname);
export const READY = EMULATOR || !!FIREBASE_CONFIG;
const IS_ADMIN_PAGE = /\/admin(\/|$)/.test(location.pathname);

export let auth = null, db = null;
if (READY) {
  // 백오피스는 이름이 다른 앱으로 띄워 로그인 상태를 따로 보관 → 같은 브라우저에서 회원 로그인과 섞이지 않음
  const app = initializeApp(EMULATOR ? { apiKey: "demo-key", projectId: "demo-chaekoreum", authDomain: "localhost" } : FIREBASE_CONFIG, IS_ADMIN_PAGE ? "admin" : undefined);
  auth = getAuth(app); auth.languageCode = "ko";
  db = getFirestore(app);
  if (EMULATOR) {
    connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, location.hostname, 8086);
  }
}
export const fs = { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, orderBy, limit, writeBatch, serverTimestamp, deleteField, startAfter, where };
export const onAuth = (fn) => READY ? onAuthStateChanged(auth, fn) : (fn(null), () => {});

// 사람이 읽을 수 있는 오류 문장
const MSG = {
  "auth/invalid-email": "이메일 주소 모양이 맞지 않아요.",
  "auth/missing-email": "이메일을 넣어 주세요.",
  "auth/email-already-in-use": "이미 가입한 이메일이에요. 로그인해 주세요.",
  "auth/weak-password": "비밀번호는 6자 이상으로 해 주세요.",
  "auth/missing-password": "비밀번호를 넣어 주세요.",
  "auth/invalid-credential": "이메일이나 비밀번호가 맞지 않아요.",
  "auth/wrong-password": "비밀번호가 맞지 않아요.",
  "auth/user-not-found": "가입하지 않은 이메일이에요.",
  "auth/user-disabled": "이용이 정지된 계정이에요.",
  "auth/too-many-requests": "너무 여러 번 시도했어요. 잠시 후 다시 해 주세요.",
  "auth/popup-closed-by-user": "구글 로그인 창이 닫혔어요.",
  "auth/cancelled-popup-request": "구글 로그인 창이 닫혔어요.",
  "auth/popup-blocked": "팝업이 막혀 있어요. 브라우저에서 팝업을 허용해 주세요.",
  "auth/requires-recent-login": "보안을 위해 다시 로그인한 뒤 해 주세요.",
  "auth/network-request-failed": "인터넷 연결을 확인해 주세요.",
  "auth/account-exists-with-different-credential": "이 이메일은 다른 방법(이메일/구글)으로 가입되어 있어요.",
  "permission-denied": "권한이 없어요. 다시 로그인해 주세요.",
};
export const errText = (e) => MSG[e && e.code] || (e && e.message) || "문제가 생겼어요. 잠시 후 다시 해 주세요.";

const back = () => ({ url: location.origin + location.pathname, handleCodeInApp: false });
export async function signUpEmail(email, pw) {
  const { user } = await createUserWithEmailAndPassword(auth, email, pw);
  await sendEmailVerification(user, back()).catch(() => sendEmailVerification(user));
  return user;
}
export const resendVerify = () => sendEmailVerification(auth.currentUser, back()).catch(() => sendEmailVerification(auth.currentUser));
export async function refreshUser() { await reload(auth.currentUser); await auth.currentUser.getIdToken(true); return auth.currentUser; }
export const signInEmail = (email, pw) => signInWithEmailAndPassword(auth, email, pw).then((r) => r.user);
// 구글: 팝업으로. 팝업이 막힌 브라우저(앱 안 브라우저 등)는 페이지를 넘겨서 로그인 → 돌아오면 googleRedirectResult()
export async function signInGoogle() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
  try { return (await signInWithPopup(auth, p)).user; }
  catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
      try { sessionStorage.setItem("ck_redirect", "1"); } catch {}
      await signInWithRedirect(auth, p); return null;
    }
    throw e;
  }
}
// 백오피스용: 처음부터 페이지를 넘겨서 로그인 (authDomain 이 사이트 주소라 막히지 않음)
export function signInGoogleRedirect() { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" }); return signInWithRedirect(auth, p); }
export async function googleRedirectResult() {
  try { if (!sessionStorage.getItem("ck_redirect")) return null; sessionStorage.removeItem("ck_redirect"); } catch { return null; }
  const r = await getRedirectResult(auth); return r && r.user;
}
export const resetPassword = (email) => sendPasswordResetEmail(auth, email, back()).catch((e) => e.code === "auth/unauthorized-continue-uri" ? sendPasswordResetEmail(auth, email) : Promise.reject(e));
// 로그인하지 않은 상태에서도: 아이디(이메일) + 지금 비밀번호로 확인한 뒤 새 비밀번호로 바꾼다
export async function changePassword(email, cur, next) {
  const wasUid = auth.currentUser && auth.currentUser.uid;
  const user = await signInWithEmailAndPassword(auth, email, cur).then((r) => r.user);
  await updatePassword(user, next);
  return { user, switched: wasUid !== user.uid };
}
export const providerOf = (u) => !u ? null : u.providerData.some((p) => p.providerId === "google.com") ? "google" : "email";
export async function reauth(pw) {
  const u = auth.currentUser;
  if (providerOf(u) === "google") return reauthenticateWithPopup(u, new GoogleAuthProvider());
  return reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pw));
}
export const removeAuthUser = () => deleteUser(auth.currentUser);
export const logout = () => signOut(auth);
