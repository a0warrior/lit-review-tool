// firebase.js
//
// Talks to Firebase Authentication (login) and Cloud Firestore (database).
// Each person's data lives under users/{their user id}/:
//   articles/{article id}   the reading list
//   themes/{theme id}       synthesis notes for each tag            (new in v2)
//   searchLog/{entry id}    one document per literature search      (new in v2)
//   settings/criteria       inclusion and exclusion criteria        (new in v2)
// The security rules in firestore.rules make sure people can only reach their own.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  addDoc,
  getDoc,
  setDoc,
  deleteDoc,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { firebaseConfig } from "./firebase-config.js";

export const mode = "firebase";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const database = getFirestore(app);

function articlesCollection(uid) {
  return collection(database, "users", uid, "articles");
}

function articleDocument(uid, articleId) {
  return doc(database, "users", uid, "articles", articleId);
}

function themesCollection(uid) {
  return collection(database, "users", uid, "themes");
}

function themeDocument(uid, themeId) {
  return doc(database, "users", uid, "themes", themeId);
}

function searchLogCollection(uid) {
  return collection(database, "users", uid, "searchLog");
}

function searchLogDocument(uid, entryId) {
  return doc(database, "users", uid, "searchLog", entryId);
}

function criteriaDocument(uid) {
  return doc(database, "users", uid, "settings", "criteria");
}

// Calls the callback with the signed-in user ({ uid, email }) or null.
export function watchSignIn(callback) {
  onAuthStateChanged(auth, (firebaseUser) => {
    if (firebaseUser) {
      callback({ uid: firebaseUser.uid, email: firebaseUser.email });
    } else {
      callback(null);
    }
  });
}

export async function signIn(email, password) {
  await signInWithEmailAndPassword(auth, email, password);
}

export async function signUp(email, password) {
  await createUserWithEmailAndPassword(auth, email, password);
}

export async function signOutUser() {
  await signOut(auth);
}

// Reads every article for this user once (no live updates needed).
export async function loadArticles(uid) {
  const snapshot = await getDocs(articlesCollection(uid));
  return snapshot.docs.map((articleSnapshot) => ({ id: articleSnapshot.id, ...articleSnapshot.data() }));
}

// Saves an article. Pass null as articleId to create a new one.
// Returns the article's id.
export async function saveArticle(uid, articleId, data) {
  if (articleId) {
    await setDoc(articleDocument(uid, articleId), data);
    return articleId;
  }
  const reference = await addDoc(articlesCollection(uid), data);
  return reference.id;
}

export async function deleteArticle(uid, articleId) {
  await deleteDoc(articleDocument(uid, articleId));
}

// ---------- New in v2: theme notes ----------

// Every theme note for this user: [{ id, tag, notes, updatedAt }].
export async function loadThemes(uid) {
  const snapshot = await getDocs(themesCollection(uid));
  return snapshot.docs.map((themeSnapshot) => ({ id: themeSnapshot.id, ...themeSnapshot.data() }));
}

// Saves the notes for one theme. The theme id is made from the tag (see themes.js).
export async function saveTheme(uid, themeId, data) {
  await setDoc(themeDocument(uid, themeId), data);
}

// ---------- New in v2: search log ----------

// Every search log entry for this user (in no particular order; the app sorts them).
export async function loadSearchLog(uid) {
  const snapshot = await getDocs(searchLogCollection(uid));
  return snapshot.docs.map((entrySnapshot) => ({ id: entrySnapshot.id, ...entrySnapshot.data() }));
}

// Saves a search log entry. Pass null as entryId to create a new one. Returns its id.
export async function saveSearchLogEntry(uid, entryId, data) {
  if (entryId) {
    await setDoc(searchLogDocument(uid, entryId), data);
    return entryId;
  }
  const reference = await addDoc(searchLogCollection(uid), data);
  return reference.id;
}

export async function deleteSearchLogEntry(uid, entryId) {
  await deleteDoc(searchLogDocument(uid, entryId));
}

// ---------- New in v2: inclusion and exclusion criteria ----------

// { inclusion, exclusion, updatedAt }, or null if nothing has been saved yet.
export async function loadCriteria(uid) {
  const snapshot = await getDoc(criteriaDocument(uid));
  return snapshot.exists() ? snapshot.data() : null;
}

export async function saveCriteria(uid, data) {
  await setDoc(criteriaDocument(uid), data);
}
