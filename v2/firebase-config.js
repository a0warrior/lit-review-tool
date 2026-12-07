// firebase-config.js
//
// Paste your Firebase web app settings here (see README.md, step 1).
// These values are safe to publish: they identify your project but do not
// grant access. Your Firestore security rules are what protect the data.
//
// Until you fill these in, the app runs in "preview mode" and keeps
// everything in this browser only.

export const firebaseConfig = {
  apiKey: "AIzaSyC0f1CkThQl3R_XQDXjvnFRMpPyihERzyg",
  authDomain: "lit-review-f080d.firebaseapp.com",
  projectId: "lit-review-f080d",
  appId: "1:1026126380102:web:9a3552baf81849af1e9e47",
};

// People sign in with a username, but Firebase only understands email addresses.
// So the app turns the username "ada" into the made-up address "ada@litreview.local".
// No email is ever sent to it. (This also means there is no "forgot password" email;
// a forgotten password has to be reset in the Firebase console.)
export const LOGIN_EMAIL_DOMAIN = "litreview.local";

// The shared demo account (create this user in Firebase, README step 3).
// Anyone who opens the site can use it, so don't put real notes in it.
export const DEMO_USERNAME = "demo";
export const DEMO_PASSWORD = "ThePassword1!";

export function isFirebaseConfigured() {
  return !firebaseConfig.apiKey.startsWith("PASTE") && !firebaseConfig.projectId.startsWith("PASTE");
}
