// local-backend.js
//
// "Preview mode": a stand-in for Firebase that keeps everything in this
// browser's localStorage. Any email and password signs in. It exists so the
// app can be tried before Firebase is set up, and works offline.

export const mode = "local";

const SESSION_KEY = "litreview.previewSession";

let authCallback = null;

function articlesKey(uid) {
  return `litreview.previewArticles.${uid}`;
}

function themesKey(uid) {
  return `litreview.previewThemes.${uid}`;
}

function searchLogKey(uid) {
  return `litreview.previewSearchLog.${uid}`;
}

function criteriaKey(uid) {
  return `litreview.previewCriteria.${uid}`;
}

function readJson(key, fallback) {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : fallback;
  } catch (error) {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    throw new Error("This browser would not let the app save data.");
  }
}

function setSession(user) {
  if (user) {
    writeJson(SESSION_KEY, user);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
  if (authCallback) authCallback(user);
}

export function watchSignIn(callback) {
  authCallback = callback;
  callback(readJson(SESSION_KEY, null));
}

export async function signIn(email) {
  const cleanEmail = email.trim().toLowerCase();
  setSession({ uid: `preview-${cleanEmail}`, email: cleanEmail });
}

export async function signUp(email) {
  return signIn(email);
}

export async function signOutUser() {
  setSession(null);
}

export async function loadArticles(uid) {
  return readJson(articlesKey(uid), []);
}

export async function saveArticle(uid, articleId, data) {
  const articles = readJson(articlesKey(uid), []);

  if (articleId) {
    const index = articles.findIndex((article) => article.id === articleId);
    if (index >= 0) {
      articles[index] = { id: articleId, ...data };
    } else {
      articles.push({ id: articleId, ...data });
    }
    writeJson(articlesKey(uid), articles);
    return articleId;
  }

  const newId = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  articles.push({ id: newId, ...data });
  writeJson(articlesKey(uid), articles);
  return newId;
}

export async function deleteArticle(uid, articleId) {
  const articles = readJson(articlesKey(uid), []);
  writeJson(articlesKey(uid), articles.filter((article) => article.id !== articleId));
}

// ---------- New in v2: theme notes ----------

export async function loadThemes(uid) {
  return readJson(themesKey(uid), []);
}

export async function saveTheme(uid, themeId, data) {
  const themes = readJson(themesKey(uid), []);
  const index = themes.findIndex((theme) => theme.id === themeId);
  if (index >= 0) {
    themes[index] = { id: themeId, ...data };
  } else {
    themes.push({ id: themeId, ...data });
  }
  writeJson(themesKey(uid), themes);
}

// ---------- New in v2: search log ----------

export async function loadSearchLog(uid) {
  return readJson(searchLogKey(uid), []);
}

export async function saveSearchLogEntry(uid, entryId, data) {
  const entries = readJson(searchLogKey(uid), []);

  if (entryId) {
    const index = entries.findIndex((entry) => entry.id === entryId);
    if (index >= 0) {
      entries[index] = { id: entryId, ...data };
    } else {
      entries.push({ id: entryId, ...data });
    }
    writeJson(searchLogKey(uid), entries);
    return entryId;
  }

  const newId = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  entries.push({ id: newId, ...data });
  writeJson(searchLogKey(uid), entries);
  return newId;
}

export async function deleteSearchLogEntry(uid, entryId) {
  const entries = readJson(searchLogKey(uid), []);
  writeJson(searchLogKey(uid), entries.filter((entry) => entry.id !== entryId));
}

// ---------- New in v2: inclusion and exclusion criteria ----------

export async function loadCriteria(uid) {
  return readJson(criteriaKey(uid), null);
}

export async function saveCriteria(uid, data) {
  writeJson(criteriaKey(uid), data);
}
