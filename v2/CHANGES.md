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
| `quotes.js` | new | Quotes: form rows, detail list, plain text, cleaning |
| `related.js` | new | Related articles: picker, lookup, delete cleanup |
| `search-log.js` | new | Search log: schema, entry form, cards, criteria card |
| `firebase.js`, `local-backend.js`, `backend.js` | changed | New data functions, same signatures in both backends |
| `index.html`, `style.css` | changed | Version text, new controls, "New in v2" styling |
| `../firestore.rules` | changed | Owner-only rule now covers everything under `users/{userId}` |

## Setup

- `fields.js`: `TOOL_VERSION_LABEL` is now "Version 2, revised design".
- `index.html`: `<title>` and the masthead text match.
- **Reading v1 articles.** Old articles lack the new fields. `getFieldValue()` in `helpers.js`
  returns a field's `defaultValue` when the article has nothing saved (only `readingStatus`
  has one: "To read"). Everything that shows or filters a field goes through it. The completeness
  count ("n of 30 fields filled") ignores fields that always have a value, so older articles don't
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
  File name `literature-review-backup-YYYY-MM-DD.json`. (`searchLog` and `criteria` are filled from Round 2.)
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
  feature 10, below.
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

### 6. Quotes and page notes
- `fields.js`: new group "Quotes and page notes" with a `quotes` field of type `quotes`.
- `quotes.js`: everything about quotes. `cleanQuotes()` forces any value into a list of
  `{ text, page, comment }` and drops completely empty quotes. `createQuotesEditor()`, `fillQuotesEditor()` and
  `readQuotesEditor()` are the add/remove rows in the form (rows are renumbered when one is removed).
  `renderQuotesList()` is the detail view. `quotesToText()` gives one line per quote,
  `"words" (p. 14) - comment`, joined with ` | `.
- Stored as an array inside the article document (no new collection or rule).
- CSV: all quotes go into one cell using `quotesToText()`. Search uses the same text, so quote
  wording is searchable.
- A page written as "p. 14" or "pp. 20-21" is shown as written; a bare "14" is shown as "p. 14".

### 7. Search log
- A fourth view in the toggle. `search-log.js` holds `SEARCH_LOG_FIELDS` (it plays the same part for the log that
  `fields.js` plays for articles), the entry form helpers, cleaning, sorting and the card drawing.
- Entries: `users/{uid}/searchLog/{id}` with date, source, terms, limits, resultsCount, screenedCount, notes.
  Newest first (by date searched, then by when it was added). Edit and two-click delete work the way they do for
  articles, in a new `<dialog id="search-dialog">`. Source and terms are required; the date starts as today.
- Criteria: one document, `users/{uid}/settings/criteria`, with `inclusion`, `exclusion` and `updatedAt`.
  Two boxes in the view, saved on blur only when changed, with the same Saved indicator as theme notes.
- Backends: `loadSearchLog`, `saveSearchLogEntry`, `deleteSearchLogEntry`, `loadCriteria`, `saveCriteria`
  in both `firebase.js` and `local-backend.js` (`getDoc` is newly imported in `firebase.js`).
- This view hides the article search box, filters and count, since they don't apply to it.
- `refreshArticles()` now loads articles, themes, search log and criteria separately. If any of the new three
  fail, one toast points to the Firestore rules, and the articles still show.

### 8. PDF link
- `fields.js`: `pdfLink` (type `url`) "Link to PDF (OneDrive or Drive)", after URL in the Citation group.
  New field option `linkText` makes the detail view show "Open PDF" instead of the address.
- Only `isSafeUrl()` addresses (http or https) become links, and they open with `rel="noopener noreferrer"`.
  Anything else is shown as plain text. There is no file input anywhere; nothing is uploaded.

### 9. Related articles
- `fields.js`: new group "Related articles" with `relatedIds` (type `articleLinks`, not searchable).
- `related.js`: `createRelatedPicker()` and friends. A scrollable list of check boxes, one per other article
  (not the article being edited), sorted by title, with a filter box that appears once there are six or more.
  A multi-select `<select>` was not used because it needs Ctrl-click and is awkward on a phone.
- The detail view lists related articles as buttons that open them. An id whose article no longer exists is
  skipped quietly (`findRelatedArticles()`); if none are left it shows "Not filled in".
- Deleting an article removes its id from the other articles that list it (`removeDeletedIdFromRelated()` in
  `app.js`). It is best effort: if one of those saves fails, the delete still goes through and the skipping
  above covers the leftover id.
- The link is one way: if A lists B, B does not automatically list A.
- CSV: related articles are written as their titles, separated by semicolons.

### 10. Duplicate warning
- `duplicates.js` (written in Round 1 for backup import) is now also used when saving a new article.
  `handleSave()` calls `confirmNotDuplicate()` first. If there is a match it opens the confirm box naming the
  existing article, with "Save anyway" and "Cancel". Cancel leaves the form open with what was typed.
- Only new articles are checked. Editing an existing article never triggers the warning.
- Matching rules are the ones listed under feature 5 above (DOI, or title plus year).

### Backup, extended
- `backup.js` now reads and writes quotes, related ids, search log entries and criteria.
- Related links in a file are ids from the file's own account. On import, articles are first saved without
  links, then the links are translated through a map from file ids to new ids (an article skipped as a
  duplicate maps to your existing copy), and saved again. A link to something not in the file is dropped.
- Search entries with the same day, source and terms as one you have are skipped. Criteria are only imported if you have
  none written yet.

### Other changes in Round 2
- `style.css`: styles for all of the above; the view buttons stay on the right when the article count is hidden.
- `README.md` (repository root): the Version 2 section and the Firestore rules step.
- `firestore.rules` (changed in Round 1): `match /users/{userId}/{document=**}` already covers
  `searchLog` and `settings/criteria`. No further rules change was needed.

## Why I made these changes (write this yourself)

