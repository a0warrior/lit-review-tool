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
  v2/                  the revised version (same files, plus the new ones listed under "Version 2")
  tests/               Playwright tests for v2 (not part of the site)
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

## Version 2

Version 2 lives in `v2/` and is the revised design. `v1/` is unchanged. Both use the same Firebase
project, accounts and articles, so everything you entered in v1 appears in v2. (Older articles just show
"Not filled in" for the new fields.)

Anything new is marked with a small purple **New in v2** tag, or a purple dot on buttons and views.

### What is new

| | Feature | Where |
| --- | --- | --- |
| 1 | **Import by DOI.** Paste a DOI or a doi.org link in the add/edit form and press Import. Authors, year, title, publication, type, URL and date accessed are filled in from Crossref (free, no key). Fields you have already filled are only replaced if you say yes. | Add/edit form |
| 2 | **Copy APA citation.** An APA 7 reference built from the article, with a copy button. Always double-check it against the APA manual. | Detail view |
| 3 | **Reading status** (To read, Reading, Read) with a filter, shown in the list, detail, table and CSV. | Toolbar, all views |
| 4 | **Themes view.** Articles grouped by tag, with a notes box per theme for drafting a synthesis. | View toggle |
| 5 | **Backup and import.** Download everything as one JSON file, and import such a file again. Importing only adds: it skips articles you already have and never deletes anything. | Buttons above the list |
| 6 | **Quotes and page notes.** Any number of quotes per article, each with a page and your own comment. | Add/edit form, detail view |
| 7 | **Search log.** Record each database search (date, source, terms, limits, results, screened, notes), plus your inclusion and exclusion criteria. | View toggle |
| 8 | **Link to PDF.** Store a OneDrive or Google Drive link to your copy. The tool never uploads files. | Add/edit form, detail view |
| 9 | **Related articles.** Link an article to others in your list, and jump between them. | Add/edit form, detail view |
| 10 | **Duplicate warning.** Saving a new article that has the same DOI, or the same title and year, as one you have asks you first. | Saving |

`v2/CHANGES.md` lists every technical change and which files it touched.

### Open it

Locally, serve the repository folder (browsers block ES modules opened straight from a file):

```
cd lit-review-tool
python3 -m http.server 8000
```

Then open http://localhost:8000/v2/. On GitHub Pages it is at
`https://YOUR-USERNAME.github.io/REPO-NAME/v2/`.

### One required step: publish the new Firestore rules

Version 1 only stored articles. Version 2 also stores theme notes, search log entries and your
criteria, in new places under your user. The old rules only allowed `articles`, so **without the new
rules those features fail with "permission denied"** (the articles themselves still load).

1. Open the Firebase console > Firestore Database > **Rules**.
2. Replace everything with the contents of `firestore.rules` from this repository.
3. Click **Publish**.

The new rule is still owner-only: a signed-in person can read and write only what is under their own
`users/{their id}/`. It covers `articles` (v1), `themes`, `searchLog` and `settings/criteria` (v2).
Nothing else needs changing in Firebase: no new sign-in settings, no indexes, no new domains.

### Things to know

- **Don't edit articles in v1 after using v2.** v1 saves only the fields it knows about, so saving in v1
  erases the quotes, related articles, PDF link, DOI and reading status v2 added to that article. v2
  keeps v1's data safely, but not the other way round.
- The DOI import talks to `api.crossref.org` from your browser. Nothing else leaves the app, and no
  personal details are sent.
- Backups contain everything you have written, so keep the file private.

### Running the tests

The tests run v2 in preview mode (no Firebase) with Crossref mocked, so they need no network or login:

```
cd tests
npm install
npx playwright install chromium
npx playwright test
```

Screenshots at a desktop size and at 390px wide are saved in `tests/output/` (not committed).

## Making version 2

1. Copy the `v1` folder and name the copy `v2`. Leave `v1` untouched so you can submit both.
2. In `v2/fields.js`, change `TOOL_VERSION_LABEL`, then add, remove or rename fields.
   The form, detail view, table, search and CSV export all follow `fields.js`.
3. Both versions use the same database, so articles you entered in v1 appear in v2. New fields
   show as "Not filled in" on older entries.

Keep notes on what you changed and why. That list is the core of the revision write-up.
