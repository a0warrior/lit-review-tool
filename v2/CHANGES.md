# Version 2: technical changes

Everything below is a change from `v1/`, listed by feature. `v1/` itself was not edited.
Items marked **(unrequested)** are small things I added or changed that were not in the brief.

## How the code is organised now

v1 had one big `app.js`. In v2 the small shared functions moved to `helpers.js`, and each new
feature got its own file, so `app.js` only wires things into the page.

| File | Status | Purpose |
| --- | --- | --- |
| `fields.js` | changed | New fields and field options (`newInV2`, `defaultValue`, `searchable`, `wide`) |
| `app.js` | changed heavily | Page wiring: new filter, third view, form, detail, backup buttons |
| `helpers.js` | new | `createElement`, `isEmptyValue`, `isSafeUrl`, `formatDate`, `showToast`, clipboard and download helpers (moved out of `app.js`) |
| `doi.js` | new | Clean a pasted DOI, call Crossref, map the answer to our fields |
| `doi-import.js` | new | The Import button: fills the form, asks before overwriting |
| `apa.js` | new | Parse the Authors field, build an APA 7 reference |
| `themes.js` | new | Group articles by tag, make safe theme ids, draw the theme cards |
| `backup.js` | new | Build the JSON backup, validate and clean an imported file, import without deleting |
| `duplicates.js` | new | Decide whether an article is probably one you already have |
| `confirm-dialog.js` | new | A reusable question / message box |
| `firebase.js`, `local-backend.js`, `backend.js` | changed | New data functions, same signatures in both backends |
| `index.html`, `style.css` | changed | Version text, new controls, "New in v2" styling |
| `../firestore.rules` | changed | Owner-only rule now covers everything under `users/{userId}` |

## Setup

- `fields.js`: `TOOL_VERSION_LABEL` is now "Version 2, revised design".
- `index.html`: `<title>` and the masthead text match.
- **Reading v1 articles.** Old articles lack the new fields. `getFieldValue()` in `helpers.js`
  returns a field's `defaultValue` when the article has nothing saved (only `readingStatus`
  has one: "To read"). Everything that shows or filters a field goes through it. The completeness
  count ("n of 27 fields filled") ignores fields that always have a value, so older articles don't
  look more complete than they are.
- **(unrequested) Saving no longer drops unknown fields.** `handleSave` starts from the stored
  article and lays the form on top. v1 replaced the whole document with only the form's fields.
- "New in v2" tags: a field with `newInV2: true` in `fields.js` gets a purple tag in the form,
  the detail view and the table header. New views and buttons get a purple dot, with the full
  words available to screen readers. Colour is `--revision` in `style.css`.

## Round 1

### 1. Import by DOI
- `fields.js`: new `doi` field (type `doi`, first in the Citation group).
- `doi.js`: `extractDoi()` accepts a bare DOI, `doi:` prefix, or a `doi.org` / `dx.doi.org` / publisher
  link (query strings and `#` parts are ignored). `fetchCrossrefWork()` calls
  `https://api.crossref.org/works/{doi}` with a 15 second timeout and turns failures into one of
  four kinds: not found, network, timeout, server. `crossrefWorkToArticleFields()` maps the answer.
- Crossref `type` to our publication types: journal-article, journal-issue/volume and
  posted-content (preprints) become "Journal article"; book-chapter/section/part become
  "Book chapter"; book, monograph, edited-book and similar become "Book"; proceedings-article
  becomes "Conference paper"; report and standard become "Report"; dissertation becomes
  "Thesis or dissertation"; anything else becomes "Other".
- Authors are written "Last, F.; Last, F." (hyphenated given names keep the hyphen: "J.-P.").
  Organizations are used as they are.
- Publication is the journal or book title, then the event name, institution, or publisher.
- Titles have HTML tags removed and entities decoded; they are only ever shown with `textContent`.
- `doi-import.js`: empty fields are filled. If a field already holds different text, a box lists
  those fields and asks "Replace with Crossref's" or "Keep mine". Date accessed is filled with today
  only when empty and is never replaced **(a choice I made)**.
- Status line under the box: loading, success (lists what was filled and what Crossref lacked), or error.
- Pressing Enter in the DOI box imports instead of submitting the form.
- No email address is sent to Crossref (its optional "polite pool" asks for one).
- `app.js` saves the bare DOI even if a link was pasted.

### 2. Copy APA citation
- `apa.js`: `buildApaSegments()` returns `{ text, italic }` pieces; `apaSegmentsToText()` joins them.
- Authors: one, two ("A, & B"), up to 20 ("A, B, & C"), more than 20 (first 19, ". . .", last).
  Both the semicolon format and v1's comma format ("Last, F., Last, F.") are understood; text that
  fits neither is kept whole rather than guessed at.
- Journal article, book chapter and conference paper: plain title, source in italics
  (chapter and conference get "In"). Book, report, thesis and website: italic title, publication shown as
  publisher or site name; thesis gets `[Thesis or dissertation, University]`; a website with no DOI and a
  date accessed gets "Retrieved ..., from ...".
- Missing parts: no year gives "(n.d.)"; no authors moves the title first; no publication, DOI or URL
  simply leaves that part out. A `javascript:` URL is never used.
- `app.js`: the "APA 7 reference" box in the detail view shows the reference with italics and a
  "Copy APA citation" button. `helpers.js` `copyTextToClipboard()` tries `navigator.clipboard`, then a
  hidden textarea with `document.execCommand("copy")`. Success and failure both use the toast.
- The note under the button says to double-check the citation. The copy is plain text, so italics
  have to be added in the document.

### 3. Reading status
- `fields.js`: `readingStatus` select (To read / Reading / Read), default "To read", in the Organize
  group, `searchable: false` so searching "read" doesn't match every article. The existing `reread`
  checkbox is unchanged.
- `index.html` and `app.js`: "Reading status" filter in the toolbar (also cleared by `clearFilters()`).
- Shown as a chip in the list and detail view, and as a "Status" column in the table. The CSV gets it
  automatically because it follows `ALL_FIELDS`.
- Because of `defaultValue`, the filter treats v1 articles as "To read".

### 4. Themes view
- `index.html` / `app.js`: third button in the view toggle and a `#themes-view` panel. `setView()` now
  loops over a `VIEWS` table instead of hard-coding two views.
- `themes.js`: `groupArticlesByTag()` puts an article under each of its tags (alphabetical) and the
  rest under "Untagged" (last). It uses the articles that pass the current search and filters.
- Each card lists its articles (click to open in the List view) and has a notes box. Notes save on
  blur, only when changed, with "Saving…", "Saved" or an error message.
- Data: `users/{uid}/themes/{themeId}`, a document of `{ tag, notes, updatedAt }`.
  `themeIdForTag()` makes the id from a lowercase letters-and-digits slug plus a short hash of the
  exact tag, so ids never contain a slash and "C++" and "C" don't collide. The untagged group is `untagged`.
- Backends: `loadThemes(uid)` and `saveTheme(uid, themeId, data)` in both `firebase.js` and
  `local-backend.js`; `backend.js` lists them in its header.
- Loading themes is separate from loading articles, so if the new Firestore rules haven't been
  published the articles still load and a toast explains the theme problem.
- Notes for a tag that no article uses any more stay in the database and in backups but are not shown.

### 5. Backup and import
- `backup.js` `buildBackup()`: `{ app, formatVersion: 2, toolVersion, exportedAt, articles, themes, searchLog, criteria }`.
  File name `literature-review-backup-YYYY-MM-DD.json`. (`searchLog` and `criteria` are empty until
  Round 2.)
- Import: a file picker, then a "Import this backup?" confirmation, then the import, then a summary
  (added, skipped as duplicates, unreadable, theme notes added or skipped).
- `parseBackupText()` checks it is JSON, an object, stamped `app: "literature-review-tool"`, has an
  `articles` list, and that `themes` / `searchLog` are lists. Files over 10 MB are refused.
- The file is treated as untrusted. `cleanImportedArticle()` rebuilds each article from `ALL_FIELDS`,
  forcing every value to the right type; unknown keys and any `id` in the file are dropped, and an
  article without a title is counted as unreadable.
- It only adds. Articles that look like duplicates (see `duplicates.js`) are skipped, including a
  second copy inside the same file. Theme notes are added only where you have none for that theme.
  Nothing is deleted or overwritten.
- `duplicates.js`: two articles are the same if the normalized DOI matches (lowercase, `doi.org`
  prefix removed), or the normalized title (lowercase, no punctuation) and year match. If either
  article has no year, the title alone decides. The save-time warning that uses the same function is
  part of Round 2.
- `confirm-dialog.js` and a `<dialog id="confirm-dialog">` in `index.html` provide the boxes used above.

### Other changes in Round 1
- `style.css`: styles for everything new; the table's Methodology, Key findings and Sample size columns are slightly
  narrower **(unrequested)** so the extra Status column fits at 1280px wide.
- **(unrequested)** `exportCsv()` puts an apostrophe in front of any cell that starts with `=`, `+`, `-`, `@`,
  tab or carriage return, so spreadsheet programs don't run it as a formula. This matters more now that
  text can come from Crossref or an imported file.
- **(unrequested)** The Authors placeholder and hint now say `Last, F.; Last, F.` (v1 showed commas).
- `firestore.rules`: see the README; one owner-only rule for everything under `users/{userId}`.

## Round 2

(to be added when Round 2 is built)

## Why I made these changes (write this yourself)

