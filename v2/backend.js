// backend.js
//
// Chooses where the data lives.
//   - Firebase, when firebase-config.js has been filled in.
//   - Your browser's own storage ("preview mode"), when it has not.
//
// Both options offer the same functions, so the rest of the app does not care
// which one it is using:
//   mode, watchSignIn, signIn, signUp, signOutUser,
//   loadArticles, saveArticle, deleteArticle
//   loadThemes, saveTheme                                  (new in v2)
//   loadSearchLog, saveSearchLogEntry, deleteSearchLogEntry (new in v2)
//   loadCriteria, saveCriteria                             (new in v2)

import { isFirebaseConfigured } from "./firebase-config.js";

export async function createBackend() {
  if (isFirebaseConfigured()) {
    return import("./firebase.js");
  }
  return import("./local-backend.js");
}
