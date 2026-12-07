// app.js
//
// The whole user interface: signing in, the reading list, the detail view,
// the table view, the themes view, the search log, the add/edit form, search and filters,
// and CSV and JSON export.
// What the tool records is defined in fields.js, not here.
//
// Version 2 moved the small shared functions into helpers.js and put each new
// feature in its own file (doi.js, apa.js, themes.js, backup.js, ...), so this
// file only wires them into the page.

import {
  FIELD_GROUPS,
  ALL_FIELDS,
  TABLE_COLUMN_KEYS,
  TOOL_VERSION_LABEL,
  PRIORITY_LABELS,
  READING_STATUSES,
} from "./fields.js";
import { LOGIN_EMAIL_DOMAIN, DEMO_USERNAME, DEMO_PASSWORD } from "./firebase-config.js";
import { createBackend } from "./backend.js";
import { drawContours } from "./contours.js";
import {
  createElement,
  isEmptyValue,
  isSafeUrl,
  formatDate,
  getFieldValue,
  showToast,
  debounce,
  downloadTextFile,
  copyTextToClipboard,
} from "./helpers.js";
import { askConfirm } from "./confirm-dialog.js";
import { extractDoi } from "./doi.js";
import { importDoiIntoForm } from "./doi-import.js";
import { buildApaSegments, apaSegmentsToText } from "./apa.js";
import { groupArticlesByTag, renderThemesView } from "./themes.js";
import { buildBackup, parseBackupText, importBackup, describeImportReport, BackupError } from "./backup.js";
import { findDuplicateArticle, describeArticle } from "./duplicates.js";
import { quotesToText, renderQuotesList, createQuotesEditor, fillQuotesEditor, readQuotesEditor } from "./quotes.js";
import {
  findRelatedArticles,
  articlesPointingAt,
  renderRelatedList,
  createRelatedPicker,
  fillRelatedPicker,
  readRelatedPicker,
} from "./related.js";
import {
  buildEntryForm,
  fillEntryForm,
  readEntryForm,
  renderSearchLogList,
  renderCriteria,
} from "./search-log.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const FIELDS_BY_KEY = Object.fromEntries(ALL_FIELDS.map((field) => [field.key, field]));

// ---------- Page elements ----------

const contoursSvg = document.getElementById("contours");
const versionNote = document.getElementById("version-note");
const account = document.getElementById("account");
const accountEmail = document.getElementById("account-email");
const signOutButton = document.getElementById("sign-out-button");

const loginSection = document.getElementById("login-section");
const loginForm = document.getElementById("login-form");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const loginError = document.getElementById("login-error");
const signInButton = document.getElementById("sign-in-button");
const createAccountButton = document.getElementById("create-account-button");
const demoBlock = document.getElementById("demo-block");
const demoButton = document.getElementById("demo-button");
const modeNotice = document.getElementById("mode-notice");

const appSection = document.getElementById("app-section");
const toolbar = document.querySelector(".toolbar");
const searchInput = document.getElementById("search-input");
const tagFilter = document.getElementById("tag-filter");
const statusFilter = document.getElementById("status-filter");
const sortSelect = document.getElementById("sort-select");
const rereadFilter = document.getElementById("reread-filter");
const resultCount = document.getElementById("result-count");
const listViewButton = document.getElementById("list-view-button");
const tableViewButton = document.getElementById("table-view-button");
const themesViewButton = document.getElementById("themes-view-button");
const searchLogViewButton = document.getElementById("search-log-view-button");
const exportButton = document.getElementById("export-button");
const exportBackupButton = document.getElementById("export-backup-button");
const importBackupButton = document.getElementById("import-backup-button");
const importBackupInput = document.getElementById("import-backup-input");
const addButton = document.getElementById("add-button");

const listView = document.getElementById("list-view");
const articleList = document.getElementById("article-list");
const listEmpty = document.getElementById("list-empty");
const detailPane = document.getElementById("detail-pane");
const tableView = document.getElementById("table-view");
const tableHead = document.getElementById("table-head");
const tableBody = document.getElementById("table-body");
const themesView = document.getElementById("themes-view");
const themeGrid = document.getElementById("theme-grid");
const searchLogView = document.getElementById("search-log-view");
const criteriaCard = document.getElementById("criteria-card");
const searchLogList = document.getElementById("search-log-list");
const addSearchButton = document.getElementById("add-search-button");

const articleDialog = document.getElementById("article-dialog");
const articleForm = document.getElementById("article-form");
const dialogTitle = document.getElementById("dialog-title");
const dialogFields = document.getElementById("dialog-fields");
const deleteButton = document.getElementById("delete-button");
const cancelButton = document.getElementById("cancel-button");
const saveButton = document.getElementById("save-button");

const searchDialog = document.getElementById("search-dialog");
const searchForm = document.getElementById("search-form");
const searchDialogTitle = document.getElementById("search-dialog-title");
const searchDialogFields = document.getElementById("search-dialog-fields");
const searchDeleteButton = document.getElementById("search-delete-button");
const searchCancelButton = document.getElementById("search-cancel-button");
const searchSaveButton = document.getElementById("search-save-button");

// ---------- App state ----------

const state = {
  backend: null,
  user: null,
  articles: [],
  themes: [], // theme notes: [{ id, tag, notes, updatedAt }]
  searchLog: [], // [{ id, date, source, terms, limits, resultsCount, screenedCount, notes }]
  criteria: null, // { inclusion, exclusion, updatedAt } or null
  selectedId: null,
  view: "list",
  editingId: null,
  deleteArmed: false,
  editingSearchId: null,
  searchDeleteArmed: false,
  contoursDrawn: false,
};

// ---------- Small helpers ----------

// The small purple "New in v2" label shown beside things added in version 2.
function createNewTag() {
  return createElement("span", "new-tag", "New in v2");
}

// Plain-text version of a field's value, for the table and for search.
function displayText(field, value) {
  if (isEmptyValue(value) && field.type !== "checkbox") return "";
  switch (field.type) {
    case "tags":
      return value.join(", ");
    case "checkbox":
      return value ? "Yes" : "No";
    case "priority":
      return `${value} of 5`;
    case "date":
      return formatDate(value);
    case "quotes":
      return quotesToText(value);
    case "articleLinks":
      return ""; // ids mean nothing as text; the detail view and CSV look the titles up
    default:
      return String(value);
  }
}

// Five little summit markers: filled ones show the priority level.
function createSummits(count) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 60 11");
  svg.setAttribute("class", "summits");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Priority ${count} of 5`);
  for (let i = 0; i < 5; i++) {
    const summit = document.createElementNS(SVG_NS, "polygon");
    const left = i * 12;
    summit.setAttribute("points", `${left + 0.5},10.5 ${left + 5.5},0.8 ${left + 10.5},10.5`);
    summit.setAttribute("class", i < count ? "on" : "off");
    svg.appendChild(summit);
  }
  return svg;
}

function createFlagIcon() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 14 14");
  svg.setAttribute("class", "flag-icon");
  svg.setAttribute("aria-hidden", "true");
  const flag = document.createElementNS(SVG_NS, "path");
  flag.setAttribute("d", "M2 1h1.4v12H2zM3.4 1.5h8.2L9.4 5l2.2 3.5H3.4z");
  svg.appendChild(flag);
  return svg;
}

// "To read", "Reading" or "Read" as a small coloured chip.
function createStatusChip(status) {
  const slug = String(status).toLowerCase().replace(/\s+/g, "-");
  return createElement("span", `status-chip status-${slug}`, status);
}

// How many of the fillable fields have something in them.
// Fields that always have a value (such as reading status) don't count, or
// every article would look a little more finished than it is.
function countFilledFields(article) {
  const fillable = ALL_FIELDS.filter((field) => field.type !== "checkbox" && field.defaultValue === undefined);
  const filled = fillable.filter((field) => !isEmptyValue(article[field.key]));
  return { filled: filled.length, total: fillable.length };
}

function getSelectedArticle() {
  return state.articles.find((article) => article.id === state.selectedId) || null;
}

// ---------- Contour map ----------

function redrawContours() {
  const drawn = drawContours(contoursSvg, {
    seed: 11,
    cellSize: 9,
    animate: !state.contoursDrawn,
  });
  if (drawn) state.contoursDrawn = true;
}

// ---------- Signing in ----------

// Usernames are 3 to 24 letters, numbers, underscores or hyphens (not case sensitive).
const USERNAME_PATTERN = /^[a-z0-9_-]{3,24}$/;

function cleanUsername(text) {
  return text.trim().toLowerCase();
}

// Firebase wants an email address, so "ada" becomes "ada@litreview.local".
function usernameToLoginEmail(username) {
  return `${username}@${LOGIN_EMAIL_DOMAIN}`;
}

function loginEmailToUsername(email) {
  return String(email).split("@")[0];
}

function describeAuthError(error) {
  switch (error && error.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "That username and password don't match an account. Check them, or create an account.";
    case "auth/email-already-in-use":
      return "That username is taken. Pick another one, or sign in if it's yours.";
    case "auth/weak-password":
      return "Use a password with at least 6 characters.";
    case "auth/invalid-email":
      return "That username can't be used. Use letters, numbers, underscores or hyphens.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes, then try again.";
    case "auth/network-request-failed":
      return "Can't reach Firebase. Check your internet connection.";
    case "auth/operation-not-allowed":
      return "Email sign-in isn't turned on in Firebase yet. See step 2 of the README.";
    default:
      return `Couldn't sign in. ${(error && error.message) || ""}`.trim();
  }
}

function setAuthBusy(isBusy) {
  signInButton.disabled = isBusy;
  createAccountButton.disabled = isBusy;
  demoButton.disabled = isBusy;
}

async function runAuth(action, rawUsername, password) {
  loginError.textContent = "";
  const username = cleanUsername(rawUsername);
  if (!username || !password) {
    loginError.textContent = "Enter your username and password.";
    return;
  }
  if (action === "signUp" && !USERNAME_PATTERN.test(username)) {
    loginError.textContent = "Usernames are 3 to 24 characters: letters, numbers, underscores and hyphens.";
    return;
  }
  setAuthBusy(true);
  try {
    await state.backend[action](usernameToLoginEmail(username), password);
  } catch (error) {
    loginError.textContent = describeAuthError(error);
  } finally {
    setAuthBusy(false);
  }
}

async function handleAuthChange(user) {
  state.user = user;
  const signedIn = Boolean(user);

  document.body.classList.toggle("signed-out", !signedIn);
  loginSection.hidden = signedIn;
  appSection.hidden = !signedIn;
  account.hidden = !signedIn;
  redrawContours();

  if (signedIn) {
    const username = loginEmailToUsername(user.email);
    accountEmail.textContent = state.backend.mode === "local" ? `${username} (preview mode)` : username;
    await refreshArticles();
  } else {
    state.articles = [];
    state.themes = [];
    state.searchLog = [];
    state.criteria = null;
    state.selectedId = null;
    passwordInput.value = "";
  }
}

// ---------- Loading and filtering articles ----------

// Loads the reading list, the theme notes, the search log and the criteria. They
// are loaded separately so a problem with one (for example, the new Firestore
// rules not yet published) doesn't stop the others from showing.
async function refreshArticles() {
  const uid = state.user.uid;
  const [articlesResult, themesResult, searchLogResult, criteriaResult] = await Promise.allSettled([
    state.backend.loadArticles(uid),
    state.backend.loadThemes(uid),
    state.backend.loadSearchLog(uid),
    state.backend.loadCriteria(uid),
  ]);

  if (articlesResult.status === "fulfilled") {
    state.articles = articlesResult.value;
  } else {
    state.articles = [];
    showToast("Couldn't load your articles. Check your connection and the Firestore rules.", true);
  }

  state.themes = themesResult.status === "fulfilled" ? themesResult.value : [];
  state.searchLog = searchLogResult.status === "fulfilled" ? searchLogResult.value : [];
  state.criteria = criteriaResult.status === "fulfilled" ? criteriaResult.value : null;

  const newPartsFailed = [themesResult, searchLogResult, criteriaResult].some((result) => result.status === "rejected");
  if (newPartsFailed && articlesResult.status === "fulfilled") {
    showToast("Couldn't load your theme notes or search log. Have you published the new Firestore rules? See the README.", true);
  }
  render();
}

// Everything typed into an article, joined into one lowercase string for searching.
// Checkboxes and priority are left out so searching "no" or "3" doesn't match them,
// and so is any field marked searchable: false (reading status, for the same reason).
function articleSearchText(article) {
  return ALL_FIELDS.filter(
    (field) => field.type !== "checkbox" && field.type !== "priority" && field.searchable !== false
  )
    .map((field) => displayText(field, getFieldValue(article, field)))
    .join(" ")
    .toLowerCase();
}

function compareArticles(sortKey) {
  switch (sortKey) {
    case "year":
      return (a, b) => (Number(b.year) || 0) - (Number(a.year) || 0);
    case "priority":
      return (a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0);
    case "title":
      return (a, b) => String(a.title || "").localeCompare(String(b.title || ""));
    case "authors":
      return (a, b) => String(a.authors || "").localeCompare(String(b.authors || ""));
    default:
      return (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
  }
}

function getVisibleArticles() {
  const searchText = searchInput.value.trim().toLowerCase();
  const selectedTag = tagFilter.value;
  const selectedStatus = statusFilter.value;
  const rereadOnly = rereadFilter.checked;
  const statusField = FIELDS_BY_KEY.readingStatus;

  return state.articles
    .filter((article) => {
      if (selectedTag && !(article.tags || []).includes(selectedTag)) return false;
      // Older articles have no status saved, so getFieldValue treats them as "To read".
      if (selectedStatus && getFieldValue(article, statusField) !== selectedStatus) return false;
      if (rereadOnly && !article.reread) return false;
      if (searchText && !articleSearchText(article).includes(searchText)) return false;
      return true;
    })
    .sort(compareArticles(sortSelect.value));
}

function clearFilters() {
  searchInput.value = "";
  tagFilter.value = "";
  statusFilter.value = "";
  rereadFilter.checked = false;
}

// ---------- Drawing the page ----------

function render() {
  renderTagFilter();
  const visible = getVisibleArticles();

  if (!visible.some((article) => article.id === state.selectedId)) {
    state.selectedId = visible.length > 0 ? visible[0].id : null;
  }

  renderCount(visible);
  renderList(visible);
  renderDetail();
  renderTable(visible);
  renderThemes(visible);
  renderSearchLog();
}

function renderTagFilter() {
  const previous = tagFilter.value;
  const allTags = new Set();
  state.articles.forEach((article) => (article.tags || []).forEach((tag) => allTags.add(tag)));
  const sortedTags = [...allTags].sort((a, b) => a.localeCompare(b));

  tagFilter.replaceChildren(new Option("All tags", ""));
  sortedTags.forEach((tag) => tagFilter.appendChild(new Option(tag, tag)));
  tagFilter.value = allTags.has(previous) ? previous : "";
}

function renderCount(visible) {
  const total = state.articles.length;
  if (total === 0) {
    resultCount.textContent = "No articles yet";
  } else if (visible.length === total) {
    resultCount.textContent = total === 1 ? "1 article" : `${total} articles`;
  } else {
    resultCount.textContent = `Showing ${visible.length} of ${total} articles`;
  }
}

function renderList(visible) {
  articleList.replaceChildren();
  listEmpty.hidden = visible.length > 0;
  listEmpty.textContent =
    state.articles.length === 0 ? "Your reading list is empty." : "No articles match these filters.";

  visible.forEach((article) => {
    const item = createElement("li");
    const button = createElement("button", "article-item");
    button.type = "button";
    button.dataset.id = article.id;
    button.setAttribute("aria-current", article.id === state.selectedId ? "true" : "false");

    button.appendChild(createElement("span", "article-item-title", article.title || "Untitled"));

    const byline = [article.authors, article.year].filter((part) => !isEmptyValue(part)).join(", ");
    button.appendChild(createElement("span", "article-item-byline", byline || "No authors yet"));

    const meta = createElement("span", "article-item-meta");
    meta.appendChild(createStatusChip(getFieldValue(article, FIELDS_BY_KEY.readingStatus)));
    if (article.priority) meta.appendChild(createSummits(Number(article.priority)));
    if (article.reread) {
      const flag = createElement("span", "reread-flag");
      flag.appendChild(createFlagIcon());
      flag.appendChild(document.createTextNode("Reread"));
      meta.appendChild(flag);
    }
    const counts = countFilledFields(article);
    meta.appendChild(createElement("span", null, `${counts.filled} of ${counts.total} fields filled`));
    button.appendChild(meta);

    button.addEventListener("click", () => selectArticle(article.id));
    item.appendChild(button);
    articleList.appendChild(item);
  });
}

// Changes the selection without rebuilding the list, so keyboard focus stays put.
function selectArticle(articleId) {
  state.selectedId = articleId;
  articleList.querySelectorAll(".article-item").forEach((button) => {
    button.setAttribute("aria-current", button.dataset.id === articleId ? "true" : "false");
  });
  renderDetail();
  scrollDetailIntoViewOnSmallScreens();
}

function scrollDetailIntoViewOnSmallScreens() {
  if (window.matchMedia("(max-width: 900px)").matches) {
    detailPane.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

// Shows one article in the List view. Used by the Table and Themes views.
function openArticleInList(articleId) {
  state.selectedId = articleId;
  setView("list");
  render();
  scrollDetailIntoViewOnSmallScreens();
}

// A link that opens in a new tab. Callers must have checked the address with isSafeUrl.
function createExternalLink(href, text) {
  const link = createElement("a", "text-link", text);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

// The "APA 7 reference" box in the detail view (new in v2).
function createApaBox(article) {
  const section = createElement("section", "detail-section apa-box");
  const heading = createElement("h3", null, "APA 7 reference");
  heading.appendChild(createNewTag());
  section.appendChild(heading);

  const segments = buildApaSegments(article);
  const preview = createElement("p", "apa-preview");
  segments.forEach((segment) => {
    preview.appendChild(segment.italic ? createElement("em", null, segment.text) : document.createTextNode(segment.text));
  });
  section.appendChild(preview);

  const actions = createElement("div", "apa-actions");
  const copyButton = createElement("button", "button", "Copy APA citation");
  copyButton.type = "button";
  copyButton.addEventListener("click", async () => {
    const copied = await copyTextToClipboard(apaSegmentsToText(segments));
    if (copied) {
      showToast("APA citation copied");
    } else {
      showToast("Couldn't copy automatically. Select the reference above and copy it yourself.", true);
    }
  });
  actions.appendChild(copyButton);
  section.appendChild(actions);

  section.appendChild(
    createElement(
      "p",
      "apa-note",
      "Built from the fields above, so please double-check it against the APA manual. It can't know volume, issue or page numbers, can't put the title in sentence case, and copies as plain text, so add the italics in your document."
    )
  );
  return section;
}

function renderDetail() {
  detailPane.replaceChildren();
  const article = getSelectedArticle();

  if (!article) {
    const empty = createElement("div", "detail-empty");
    if (state.articles.length === 0) {
      empty.appendChild(createElement("h2", null, "No articles yet"));
      empty.appendChild(createElement("p", null, "Add the first article you've read to start your reading list."));
      const addFirst = createElement("button", "button primary", "Add article");
      addFirst.type = "button";
      addFirst.addEventListener("click", () => openDialog(null));
      empty.appendChild(addFirst);
    } else {
      empty.appendChild(createElement("h2", null, "Nothing selected"));
      empty.appendChild(createElement("p", null, "No articles match the current filters. Clear them to see your full list."));
    }
    detailPane.appendChild(empty);
    return;
  }

  // Title and edit button
  const header = createElement("header", "detail-header");
  header.appendChild(createElement("h2", "detail-title", article.title || "Untitled"));
  const editButton = createElement("button", "button", "Edit");
  editButton.type = "button";
  editButton.addEventListener("click", () => openDialog(article));
  header.appendChild(editButton);
  detailPane.appendChild(header);

  // Citation line: Authors (Year). Publication.
  const citation = createElement("p", "detail-citation");
  const citationParts = [];
  if (article.authors) citationParts.push(article.authors);
  if (article.year) citationParts.push(`(${article.year}).`);
  citation.appendChild(document.createTextNode(citationParts.join(" ")));
  if (article.publication) {
    citation.appendChild(document.createTextNode(" "));
    citation.appendChild(createElement("em", null, article.publication));
    citation.appendChild(document.createTextNode("."));
  }
  if (isSafeUrl(article.url)) {
    citation.appendChild(document.createTextNode(" "));
    citation.appendChild(createExternalLink(article.url, "Open article"));
  }
  detailPane.appendChild(citation);

  // Reading status, priority, reread flag, and how complete the entry is
  const meta = createElement("div", "detail-meta");
  meta.appendChild(createStatusChip(getFieldValue(article, FIELDS_BY_KEY.readingStatus)));

  const priorityItem = createElement("span", "meta-item");
  if (article.priority) {
    priorityItem.appendChild(createSummits(Number(article.priority)));
    priorityItem.appendChild(createElement("span", null, PRIORITY_LABELS[article.priority] || `Priority ${article.priority}`));
  } else {
    priorityItem.appendChild(createElement("span", "meta-muted", "Priority not set"));
  }
  meta.appendChild(priorityItem);

  if (article.reread) {
    const flag = createElement("span", "reread-flag");
    flag.appendChild(createFlagIcon());
    flag.appendChild(document.createTextNode("Reread later"));
    meta.appendChild(flag);
  }

  const counts = countFilledFields(article);
  const completeness = createElement("span", "completeness");
  completeness.appendChild(createElement("span", null, `${counts.filled} of ${counts.total} fields filled`));
  const bar = createElement("span", "completeness-bar");
  const barFill = createElement("span");
  barFill.style.width = `${Math.round((counts.filled / counts.total) * 100)}%`;
  bar.appendChild(barFill);
  completeness.appendChild(bar);
  meta.appendChild(completeness);
  detailPane.appendChild(meta);

  // Tags
  if (!isEmptyValue(article.tags)) {
    const tagRow = createElement("div", "tag-row");
    article.tags.forEach((tag) => tagRow.appendChild(createElement("span", "tag", tag)));
    detailPane.appendChild(tagRow);
  }

  detailPane.appendChild(createApaBox(article));

  // Every other field, grouped
  FIELD_GROUPS.forEach((group) => {
    if (group.hideInDetail) return;
    const fields = group.fields.filter((field) => !field.hideInDetail);
    if (fields.length === 0) return;

    const section = createElement("section", "detail-section");
    section.appendChild(createElement("h3", null, group.title));
    const list = createElement("dl", "detail-fields");

    fields.forEach((field) => {
      const isWideField = field.type === "textarea" || field.type === "quotes" || field.type === "articleLinks";
      const item = createElement("div", isWideField ? "detail-item wide" : "detail-item");
      const term = createElement("dt", null, field.label);
      if (field.newInV2) term.appendChild(createNewTag());
      item.appendChild(term);

      let value = getFieldValue(article, field);
      // Related articles that were deleted are skipped quietly, so if none are
      // left it counts as empty. Quotes with nothing in them do too.
      if (field.type === "articleLinks" && findRelatedArticles(article, state.articles).length === 0) value = [];
      if (field.type === "quotes" && quotesToText(value) === "") value = [];
      const definition = createElement("dd");

      if (isEmptyValue(value)) {
        definition.textContent = "Not filled in";
        definition.classList.add("not-filled");
      } else if (field.type === "url" && isSafeUrl(value)) {
        definition.appendChild(createExternalLink(value, field.linkText || value));
      } else if (field.type === "doi" && extractDoi(value)) {
        const doi = extractDoi(value);
        definition.appendChild(createExternalLink(`https://doi.org/${doi}`, doi));
      } else if (field.type === "quotes") {
        definition.classList.add("rich");
        definition.appendChild(renderQuotesList(value));
      } else if (field.type === "articleLinks") {
        definition.classList.add("rich");
        definition.appendChild(renderRelatedList(findRelatedArticles(article, state.articles), openArticleInList));
      } else {
        definition.textContent = displayText(field, value);
      }

      item.appendChild(definition);
      list.appendChild(item);
    });

    section.appendChild(list);
    detailPane.appendChild(section);
  });
}

function renderTable(visible) {
  tableHead.replaceChildren();
  tableBody.replaceChildren();

  TABLE_COLUMN_KEYS.forEach((key) => {
    const field = FIELDS_BY_KEY[key];
    const header = createElement("th", null, field.shortLabel || field.label);
    if (field.newInV2) header.appendChild(createNewTag());
    header.scope = "col";
    header.dataset.key = key;
    tableHead.appendChild(header);
  });

  if (visible.length === 0) {
    const row = createElement("tr");
    const cell = createElement("td", "table-empty", state.articles.length === 0 ? "Your reading list is empty." : "No articles match these filters.");
    cell.colSpan = TABLE_COLUMN_KEYS.length;
    row.appendChild(cell);
    tableBody.appendChild(row);
    return;
  }

  visible.forEach((article) => {
    const row = createElement("tr");
    TABLE_COLUMN_KEYS.forEach((key) => {
      const field = FIELDS_BY_KEY[key];
      const cell = createElement("td");
      cell.dataset.key = key;

      if (key === "title") {
        const open = createElement("button", "link-button", article.title || "Untitled");
        open.type = "button";
        open.addEventListener("click", () => openArticleInList(article.id));
        cell.appendChild(open);
      } else {
        cell.appendChild(createElement("div", "cell-clamp", displayText(field, getFieldValue(article, field))));
      }
      row.appendChild(cell);
    });
    tableBody.appendChild(row);
  });
}

// ---------- Themes view (new in v2) ----------

function renderThemes(visible) {
  const notesById = Object.fromEntries(state.themes.map((theme) => [theme.id, theme.notes || ""]));
  renderThemesView(themeGrid, groupArticlesByTag(visible), notesById, {
    onOpenArticle: openArticleInList,
    onSaveNotes: saveThemeNotes,
  });
}

async function saveThemeNotes(group, notes) {
  const data = { tag: group.tag || "", notes, updatedAt: Date.now() };

  // Update the copy in memory first, so redrawing the page mid-save can't show old notes.
  const savedTheme = { id: group.id, ...data };
  const existingIndex = state.themes.findIndex((theme) => theme.id === group.id);
  if (existingIndex >= 0) {
    state.themes[existingIndex] = savedTheme;
  } else {
    state.themes.push(savedTheme);
  }

  await state.backend.saveTheme(state.user.uid, group.id, data);
}

// ---------- Switching views ----------

const VIEWS = {
  list: { panel: listView, button: listViewButton },
  table: { panel: tableView, button: tableViewButton },
  themes: { panel: themesView, button: themesViewButton },
  searchLog: { panel: searchLogView, button: searchLogViewButton },
};

function setView(view) {
  state.view = view;
  Object.entries(VIEWS).forEach(([name, parts]) => {
    parts.panel.hidden = name !== view;
    parts.button.setAttribute("aria-pressed", String(name === view));
  });
  // The search box, filters and article count are about articles, so the
  // search log (which has its own content) hides them.
  toolbar.hidden = view === "searchLog";
  resultCount.hidden = view === "searchLog";
}

// ---------- The add / edit form ----------

// A form label, with the "New in v2" tag when the field is new.
function createFieldLabel(field, inputId) {
  const label = createElement("label", null, field.label);
  label.htmlFor = inputId;
  if (field.newInV2) label.appendChild(createNewTag());
  return label;
}

// The DOI box: a text input, an Import button, and a line for progress and errors.
function createDoiBox(field, id) {
  const row = createElement("div", "doi-row");
  const input = createElement("input");
  input.type = "text";
  input.id = id;
  input.name = field.key;
  input.autocomplete = "off";
  input.spellcheck = false;
  if (field.placeholder) input.placeholder = field.placeholder;
  row.appendChild(input);

  const importButton = createElement("button", "button", "Import");
  importButton.type = "button";
  row.appendChild(importButton);

  const statusElement = createElement("p", "import-status");
  statusElement.setAttribute("role", "status");

  const runImport = () => importDoiIntoForm(articleForm, { doiInput: input, importButton, statusElement });
  importButton.addEventListener("click", runImport);
  // Enter in this box should import, not try to save the whole form.
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      runImport();
    }
  });

  return { row, statusElement };
}

function createFormInput(field) {
  const id = `field-${field.key}`;
  const isWide = field.wide || field.type === "textarea" || field.type === "tags";
  const wrapper = createElement("div", isWide ? "form-field wide" : "form-field");

  if (field.type === "checkbox") {
    const label = createElement("label", "checkbox-field");
    const input = createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.name = field.key;
    label.appendChild(input);
    label.appendChild(document.createTextNode(field.label));
    if (field.newInV2) label.appendChild(createNewTag());
    wrapper.appendChild(label);
    return wrapper;
  }

  if (field.type === "quotes" || field.type === "articleLinks") {
    // These have several controls, so the label is a plain caption rather than tied to one input.
    wrapper.classList.add("wide");
    const caption = createElement("p", "field-caption", field.label);
    if (field.newInV2) caption.appendChild(createNewTag());
    wrapper.appendChild(caption);
    wrapper.appendChild(field.type === "quotes" ? createQuotesEditor(field) : createRelatedPicker(field));
    if (field.hint) wrapper.appendChild(createElement("p", "field-hint", field.hint));
    return wrapper;
  }

  wrapper.appendChild(createFieldLabel(field, id));

  if (field.type === "doi") {
    const box = createDoiBox(field, id);
    wrapper.appendChild(box.row);
    wrapper.appendChild(box.statusElement);
    if (field.hint) wrapper.appendChild(createElement("p", "field-hint", field.hint));
    return wrapper;
  }

  let input;
  if (field.type === "textarea") {
    input = createElement("textarea");
    input.rows = 3;
  } else if (field.type === "select") {
    input = createElement("select");
    // A field with a default always has a value, so it gets no "Choose one" entry.
    if (field.defaultValue === undefined) input.appendChild(new Option("Choose one", ""));
    field.options.forEach((option) => input.appendChild(new Option(option, option)));
  } else if (field.type === "priority") {
    input = createElement("select");
    input.appendChild(new Option("Not rated", ""));
    Object.entries(PRIORITY_LABELS).forEach(([value, text]) => input.appendChild(new Option(text, value)));
  } else {
    input = createElement("input");
    input.type = field.type === "tags" ? "text" : field.type;
    if (field.type === "number") {
      input.min = "1800";
      input.max = "2100";
    }
  }

  input.id = id;
  input.name = field.key;
  if (field.required) input.required = true;
  if (field.placeholder) input.placeholder = field.placeholder;
  wrapper.appendChild(input);

  if (field.hint) wrapper.appendChild(createElement("p", "field-hint", field.hint));
  return wrapper;
}

function buildForm() {
  dialogFields.replaceChildren();
  FIELD_GROUPS.forEach((group) => {
    const fieldset = createElement("fieldset");
    fieldset.appendChild(createElement("legend", null, group.title));
    const grid = createElement("div", "field-grid");
    group.fields.forEach((field) => grid.appendChild(createFormInput(field)));
    fieldset.appendChild(grid);
    dialogFields.appendChild(fieldset);
  });
}

function clearDoiStatus() {
  const status = dialogFields.querySelector(".import-status");
  if (status) {
    status.textContent = "";
    status.className = "import-status";
  }
}

// The quotes rows and the related-articles picker aren't ordinary inputs, so
// they are filled separately. The picker lists every article except the one
// being edited.
function fillCustomControls(article) {
  const otherArticles = state.articles.filter((other) => !article || other.id !== article.id);
  ALL_FIELDS.forEach((field) => {
    const control = dialogFields.querySelector(`[data-field-key="${field.key}"]`);
    if (!control) return;
    if (field.type === "quotes") fillQuotesEditor(control, article ? article[field.key] : []);
    if (field.type === "articleLinks") fillRelatedPicker(control, otherArticles, article ? article[field.key] : []);
  });
}

function fillForm(article) {
  articleForm.reset();
  clearDoiStatus();
  fillCustomControls(article);
  if (!article) return;

  ALL_FIELDS.forEach((field) => {
    if (field.type === "quotes" || field.type === "articleLinks") return; // filled by fillCustomControls
    const input = articleForm.elements[field.key];
    const value = getFieldValue(article, field);
    if (field.type === "checkbox") {
      input.checked = Boolean(value);
    } else if (field.type === "tags") {
      input.value = (value || []).join(", ");
    } else {
      input.value = isEmptyValue(value) ? "" : String(value);
    }
  });
}

// Turns what is typed in the form into the object that gets saved.
function readForm() {
  const data = {};
  ALL_FIELDS.forEach((field) => {
    if (field.type === "quotes") {
      data[field.key] = readQuotesEditor(dialogFields.querySelector(`[data-field-key="${field.key}"]`));
      return;
    }
    if (field.type === "articleLinks") {
      data[field.key] = readRelatedPicker(dialogFields.querySelector(`[data-field-key="${field.key}"]`));
      return;
    }
    const input = articleForm.elements[field.key];
    switch (field.type) {
      case "checkbox":
        data[field.key] = input.checked;
        break;
      case "tags":
        data[field.key] = input.value
          .split(",")
          .map((tag) => tag.trim())
          .filter((tag) => tag !== "");
        break;
      case "number":
      case "priority":
        data[field.key] = input.value === "" ? "" : Number(input.value);
        break;
      case "doi":
        // Save the bare DOI even if a link was pasted. If it isn't a DOI, keep what was typed.
        data[field.key] = extractDoi(input.value) || input.value.trim();
        break;
      default:
        data[field.key] = input.value.trim();
    }
  });
  return data;
}

function resetDeleteButton() {
  state.deleteArmed = false;
  deleteButton.textContent = "Delete article";
  deleteButton.classList.remove("armed");
}

function openDialog(article) {
  state.editingId = article ? article.id : null;
  dialogTitle.textContent = article ? "Edit article" : "Add article";
  deleteButton.hidden = !article;
  resetDeleteButton();
  fillForm(article);
  articleDialog.showModal();
  dialogFields.scrollTop = 0;
  // New articles start at the DOI box, because importing fills in the rest.
  (article ? articleForm.elements.authors : articleForm.elements.doi).focus();
}

// Before saving a NEW article, check whether it looks like one already in the
// list. Returns true if it is fine to go on saving.
async function confirmNotDuplicate(data) {
  const duplicate = findDuplicateArticle(data, state.articles);
  if (!duplicate) return true;
  return askConfirm({
    title: "This looks like a duplicate",
    message: "You already have an article with the same DOI, or the same title and year:",
    details: [describeArticle(duplicate)],
    confirmLabel: "Save anyway",
    cancelLabel: "Cancel",
  });
}

async function handleSave(event) {
  event.preventDefault();

  if (!state.editingId && !(await confirmNotDuplicate(readForm()))) return;

  saveButton.disabled = true;
  saveButton.textContent = "Saving";

  try {
    const existing = state.articles.find((article) => article.id === state.editingId);

    // Start from everything already stored on the article, then lay the form on top.
    // That way, fields this version of the form doesn't know about are never lost.
    const { id: ignoredId, ...storedFields } = existing || {};
    const data = { ...storedFields, ...readForm() };
    data.createdAt = existing && existing.createdAt ? existing.createdAt : Date.now();
    data.updatedAt = Date.now();

    const savedId = await state.backend.saveArticle(state.user.uid, state.editingId, data);
    const savedArticle = { id: savedId, ...data };

    if (existing) {
      state.articles = state.articles.map((article) => (article.id === savedId ? savedArticle : article));
    } else {
      state.articles.push(savedArticle);
    }

    // If a filter would hide the article just saved, clear the filters so it shows.
    if (!getVisibleArticles().some((article) => article.id === savedId)) clearFilters();
    state.selectedId = savedId;

    articleDialog.close();
    render();
    showToast("Saved");
  } catch (error) {
    showToast("Couldn't save the article. Check your connection and try again.", true);
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = "Save article";
  }
}

// Other articles may list the deleted one as related. Take it out of their
// lists so no dangling id is left behind. This is tidying only: if one of these
// saves fails, the article is still deleted, and the detail view skips ids it
// can't find anyway.
async function removeDeletedIdFromRelated(deletedId) {
  for (const other of articlesPointingAt(deletedId, state.articles)) {
    const { id, ...storedFields } = other;
    const updated = { ...storedFields, relatedIds: other.relatedIds.filter((relatedId) => relatedId !== deletedId) };
    try {
      await state.backend.saveArticle(state.user.uid, id, updated);
      other.relatedIds = updated.relatedIds;
    } catch (error) {
      // Left as is; see above.
    }
  }
}

async function handleDelete() {
  // First click arms the button; the second click deletes.
  if (!state.deleteArmed) {
    state.deleteArmed = true;
    deleteButton.textContent = "Click again to delete";
    deleteButton.classList.add("armed");
    return;
  }

  deleteButton.disabled = true;
  try {
    const deletedId = state.editingId;
    await state.backend.deleteArticle(state.user.uid, deletedId);
    await removeDeletedIdFromRelated(deletedId);
    state.articles = state.articles.filter((article) => article.id !== deletedId);
    articleDialog.close();
    render();
    showToast("Deleted");
  } catch (error) {
    showToast("Couldn't delete the article. Check your connection and try again.", true);
  } finally {
    deleteButton.disabled = false;
  }
}

// ---------- CSV export ----------

// Quotes a value for CSV. Excel and Sheets run any cell that starts with = + - @
// as a formula, which is a risk when the text came from a file or a website.
// A leading apostrophe makes them show as plain text instead.
function csvCell(value) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function exportCsv() {
  if (state.articles.length === 0) {
    showToast("Add an article before exporting.", true);
    return;
  }

  const headerRow = ALL_FIELDS.map((field) => csvCell(field.label)).join(",");
  const dataRows = state.articles.map((article) =>
    ALL_FIELDS.map((field) => {
      const value = getFieldValue(article, field);
      if (field.type === "tags") return csvCell((value || []).join("; "));
      if (field.type === "checkbox") return csvCell(value ? "Yes" : "No");
      if (field.type === "quotes") return csvCell(quotesToText(value)); // all quotes in one cell
      if (field.type === "articleLinks") {
        return csvCell(findRelatedArticles(article, state.articles).map((other) => other.title || "Untitled").join("; "));
      }
      return csvCell(isEmptyValue(value) ? "" : value);
    }).join(",")
  );

  // The leading byte-order mark (﻿) lets Excel read accented characters correctly.
  const csv = "﻿" + [headerRow, ...dataRows].join("\r\n");
  downloadTextFile("literature-review-articles.csv", "text/csv;charset=utf-8", csv);
  showToast("Exported as CSV");
}

// ---------- Search log (new in v2) ----------

function renderSearchLog() {
  renderCriteria(criteriaCard, state.criteria, { onSave: saveCriteriaFromView });
  renderSearchLogList(searchLogList, state.searchLog, { onEdit: openSearchDialog });
}

async function saveCriteriaFromView(criteria) {
  const data = { inclusion: criteria.inclusion, exclusion: criteria.exclusion, updatedAt: Date.now() };
  await state.backend.saveCriteria(state.user.uid, data);
  // Not redrawing here: that would rebuild the boxes while the person may be typing in the other one.
  state.criteria = data;
}

function resetSearchDeleteButton() {
  state.searchDeleteArmed = false;
  searchDeleteButton.textContent = "Delete search";
  searchDeleteButton.classList.remove("armed");
}

function openSearchDialog(entry) {
  state.editingSearchId = entry ? entry.id : null;
  searchDialogTitle.textContent = entry ? "Edit search" : "Add search";
  searchDeleteButton.hidden = !entry;
  resetSearchDeleteButton();
  fillEntryForm(searchForm, entry);
  searchDialog.showModal();
  searchDialogFields.scrollTop = 0;
  searchForm.elements.source.focus();
}

async function handleSearchSave(event) {
  event.preventDefault();
  const data = readEntryForm(searchForm);
  if (!data) {
    showToast("Enter at least a source or some search terms.", true);
    return;
  }

  searchSaveButton.disabled = true;
  searchSaveButton.textContent = "Saving";
  try {
    const existing = state.searchLog.find((entry) => entry.id === state.editingSearchId);
    if (existing && existing.createdAt) data.createdAt = existing.createdAt;

    const savedId = await state.backend.saveSearchLogEntry(state.user.uid, state.editingSearchId, data);
    const savedEntry = { id: savedId, ...data };
    if (existing) {
      state.searchLog = state.searchLog.map((entry) => (entry.id === savedId ? savedEntry : entry));
    } else {
      state.searchLog.push(savedEntry);
    }
    searchDialog.close();
    renderSearchLog();
    showToast("Search saved");
  } catch (error) {
    showToast("Couldn't save the search. Check your connection and the Firestore rules.", true);
  } finally {
    searchSaveButton.disabled = false;
    searchSaveButton.textContent = "Save search";
  }
}

async function handleSearchDelete() {
  // Same two-click delete as for articles.
  if (!state.searchDeleteArmed) {
    state.searchDeleteArmed = true;
    searchDeleteButton.textContent = "Click again to delete";
    searchDeleteButton.classList.add("armed");
    return;
  }

  searchDeleteButton.disabled = true;
  try {
    await state.backend.deleteSearchLogEntry(state.user.uid, state.editingSearchId);
    state.searchLog = state.searchLog.filter((entry) => entry.id !== state.editingSearchId);
    searchDialog.close();
    renderSearchLog();
    showToast("Deleted");
  } catch (error) {
    showToast("Couldn't delete the search. Check your connection and try again.", true);
  } finally {
    searchDeleteButton.disabled = false;
  }
}

// ---------- JSON backup (new in v2) ----------

function exportBackupFile() {
  const backup = buildBackup({
    articles: state.articles,
    themes: state.themes,
    searchLog: state.searchLog,
    criteria: state.criteria,
  });
  const today = backup.exportedAt.slice(0, 10);
  downloadTextFile(`literature-review-backup-${today}.json`, "application/json", JSON.stringify(backup, null, 2));
  showToast("Backup downloaded");
}

async function showImportProblem(message) {
  await askConfirm({ title: "Couldn't import that file", message, confirmLabel: "OK", cancelLabel: null });
}

async function handleBackupFileChosen() {
  const file = importBackupInput.files[0];
  // Clear the input so choosing the same file again still triggers this.
  importBackupInput.value = "";
  if (!file) return;

  let backup;
  try {
    backup = parseBackupText(await file.text(), file.size);
  } catch (error) {
    await showImportProblem(error instanceof BackupError ? error.message : "That file couldn't be read.");
    return;
  }

  const exportedOn = backup.exportedAt ? new Date(backup.exportedAt).toLocaleDateString() : "an unknown date";
  const wantsImport = await askConfirm({
    title: "Import this backup?",
    message: `Made on ${exportedOn}. It has ${backup.articles.length} article(s), ${backup.themes.length} theme note(s) and ${backup.searchLog.length} search log entr${backup.searchLog.length === 1 ? "y" : "ies"}. Importing only adds: nothing you have now is deleted or changed, and articles that look like ones you already have are skipped.`,
    confirmLabel: "Import",
    cancelLabel: "Cancel",
  });
  if (!wantsImport) return;

  importBackupButton.disabled = true;
  try {
    const report = await importBackup(backup, {
      backend: state.backend,
      uid: state.user.uid,
      existing: {
        articles: state.articles,
        themes: state.themes,
        searchLog: state.searchLog,
        criteria: state.criteria,
      },
    });
    await refreshArticles();
    await askConfirm({
      title: "Import finished",
      details: describeImportReport(report),
      confirmLabel: "OK",
      cancelLabel: null,
    });
  } catch (error) {
    await showImportProblem("Something went wrong part-way through. Nothing was deleted, so you can safely try again.");
    await refreshArticles();
  } finally {
    importBackupButton.disabled = false;
  }
}

// ---------- Wiring and start-up ----------

function wireEvents() {
  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runAuth("signIn", usernameInput.value, passwordInput.value);
  });
  createAccountButton.addEventListener("click", () => {
    runAuth("signUp", usernameInput.value, passwordInput.value);
  });
  demoButton.addEventListener("click", () => runAuth("signIn", DEMO_USERNAME, DEMO_PASSWORD));
  signOutButton.addEventListener("click", () => state.backend.signOutUser());

  searchInput.addEventListener("input", render);
  tagFilter.addEventListener("change", render);
  statusFilter.addEventListener("change", render);
  sortSelect.addEventListener("change", render);
  rereadFilter.addEventListener("change", render);

  Object.entries(VIEWS).forEach(([name, parts]) => {
    parts.button.addEventListener("click", () => setView(name));
  });
  addButton.addEventListener("click", () => openDialog(null));
  exportButton.addEventListener("click", exportCsv);
  exportBackupButton.addEventListener("click", exportBackupFile);
  importBackupButton.addEventListener("click", () => importBackupInput.click());
  importBackupInput.addEventListener("change", handleBackupFileChosen);

  articleForm.addEventListener("submit", handleSave);
  deleteButton.addEventListener("click", handleDelete);
  cancelButton.addEventListener("click", () => articleDialog.close());
  articleDialog.addEventListener("close", resetDeleteButton);

  addSearchButton.addEventListener("click", () => openSearchDialog(null));
  searchForm.addEventListener("submit", handleSearchSave);
  searchDeleteButton.addEventListener("click", handleSearchDelete);
  searchCancelButton.addEventListener("click", () => searchDialog.close());
  searchDialog.addEventListener("close", resetSearchDeleteButton);

  window.addEventListener("resize", debounce(redrawContours, 200));
}

async function start() {
  versionNote.textContent = TOOL_VERSION_LABEL;
  document.title = `Literature Review Tool, ${TOOL_VERSION_LABEL}`;
  demoBlock.hidden = !DEMO_USERNAME;

  READING_STATUSES.forEach((status) => statusFilter.appendChild(new Option(status, status)));

  buildForm();
  buildEntryForm(searchDialogFields);
  wireEvents();
  redrawContours();

  try {
    state.backend = await createBackend();
  } catch (error) {
    loginError.textContent = "Couldn't load Firebase. Check your internet connection and reload the page.";
    return;
  }

  if (state.backend.mode === "local") {
    modeNotice.textContent =
      "Preview mode. Firebase isn't set up yet, so any username works and your articles stay in this browser only.";
    modeNotice.hidden = false;
  }

  state.backend.watchSignIn(handleAuthChange);
}

start();
