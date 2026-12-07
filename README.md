# Literature Review Tool

A small web app for recording, organizing and critiquing the articles you read.
Plain HTML, CSS and JavaScript, with Firebase for login and storage, hosted free on GitHub Pages.

```
lit-review-tool/
  firestore.rules      security rules to paste into Firebase
  v1/                  the original version of the tool
    index.html
    style.css
    app.js             the interface
    fields.js          what the tool records (edit this to revise the tool)
    firebase-config.js your Firebase settings and the demo login
    firebase.js        login and database calls
    local-backend.js   preview mode, used until Firebase is set up
    backend.js
    contours.js        draws the contour-line map
```

## Try it now (preview mode)

Browsers block ES modules opened straight from a file, so serve the folder:

```
cd lit-review-tool
python3 -m http.server 8000
```

Open http://localhost:8000/v1/ and sign in with any username and password. In preview mode your
articles stay in that browser only. Once Firebase is set up (below), the same page uses it
automatically.

## Set up Firebase (free Spark plan, no card needed)

1. **Create the project.** At https://console.firebase.google.com choose Add project. Then
   Project settings > Your apps > Add app > Web (`</>`). Copy the `firebaseConfig` values
   into `v1/firebase-config.js`.
2. **Turn on login.** Build > Authentication > Get started > Sign-in method > Email/Password > Enable.
3. **Create the demo user.** Authentication > Users > Add user. Firebase only accepts emails,
   so enter `demo@litreview.local` (your `DEMO_USERNAME`, then `@`, then `LOGIN_EMAIL_DOMAIN`
   from `firebase-config.js`) and the same password as `DEMO_PASSWORD`.
4. **Create the database.** Build > Firestore Database > Create database (production mode, any
   location near you). Then open the Rules tab, paste in `firestore.rules`, and Publish.
5. **Allow your site to sign in.** Authentication > Settings > Authorized domains > Add domain:
   `YOUR-USERNAME.github.io`. (`localhost` is already allowed.)

The Firebase settings in `firebase-config.js` are meant to be public. The Firestore rules are
what keep each person's articles private.

## Publish on GitHub Pages (free)

1. Create a public repository and push the contents of `lit-review-tool/`.
2. Settings > Pages > Build and deployment > Deploy from a branch > `main`, folder `/ (root)`.
3. After a minute the tool is at `https://YOUR-USERNAME.github.io/REPO-NAME/v1/`.

## How usernames work

People sign in with a username, but Firebase's login only understands email addresses. The app
turns the username `ada` into the made-up address `ada@litreview.local` before talking to
Firebase. No email is ever sent. Two things follow from that:

- There is no "forgot password" email. If you forget a password, reset it yourself in
  Firebase console > Authentication > Users (the user appears as `username@litreview.local`).
- Usernames are 3 to 24 letters, numbers, underscores or hyphens, and are not case sensitive.

## About the demo account

The demo login is shared, so anyone who opens the site can read, change or delete what is in it.
Don't put real notes there. For your own reading, create a normal account with your own email.

## Making version 2

1. Copy the `v1` folder and name the copy `v2`. Leave `v1` untouched so you can submit both.
2. In `v2/fields.js`, change `TOOL_VERSION_LABEL`, then add, remove or rename fields.
   The form, detail view, table, search and CSV export all follow `fields.js`.
3. Both versions use the same database, so articles you entered in v1 appear in v2. New fields
   show as "Not filled in" on older entries.

Keep notes on what you changed and why. That list is the core of the revision write-up.
