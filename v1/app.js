// app.js
//
// The whole user interface: signing in, the reading list, the detail view,
// the table view, the add/edit form, search and filters, and CSV export.
// What the tool records is defined in fields.js, not here.

import {
  FIELD_GROUPS,
  ALL_FIELDS,
  TABLE_COLUMN_KEYS,
  TOOL_VERSION_LABEL,
  PRIORITY_LABELS,
} from "./fields.js";
import { LOGIN_EMAIL_DOMAIN, DEMO_USERNAME, DEMO_PASSWORD } from "./firebase-config.js";
import { createBackend } from "./backend.js";
import { drawContours } from "./contours.js";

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
const searchInput = document.getElementById("search-input");
const tagFilter = document.getElementById("tag-filter");
const sortSelect = document.getElementById("sort-select");
const rereadFilter = document.getElementById("reread-filter");
const resultCount = document.getElementById("result-count");
const listViewButton = document.getElementById("list-view-button");
const tableViewButton = document.getElementById("table-view-button");
const exportButton = document.getElementById("export-button");
const addButton = document.getElementById("add-button");

const listView = document.getElementById("list-view");
const articleList = document.getElementById("article-list");
const listEmpty = document.getElementById("list-empty");
const detailPane = document.getElementById("detail-pane");
const tableView = document.getElementById("table-view");
const tableHead = document.getElementById("table-head");
const tableBody = document.getElementById("table-body");

const articleDialog = document.getElementById("article-dialog");
const articleForm = document.getElementById("article-form");
const dialogTitle = document.getElementById("dialog-title");
const dialogFields = document.getElementById("dialog-fields");
const deleteButton = document.getElementById("delete-button");
const cancelButton = document.getElementById("cancel-button");
const saveButton = document.getElementById("save-button");
const toast = document.getElementById("toast");

// ---------- App state ----------

const state = {
  backend: null,
  user: null,
  articles: [],
  selectedId: null,
  view: "list",
  editingId: null,
  deleteArmed: false,
  contoursDrawn: false,
};

// ---------- Small helpers ----------

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function isEmptyValue(value) {
  if (Array.isArray(value)) return value.length === 0;
  return value === undefined || value === null || String(value).trim() === "";
}

// Only allow normal web links, so a saved URL can never run code.
function isSafeUrl(text) {
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch (error) {
    return false;
  }
}

// "2026-12-07" becomes "December 7, 2026" (without shifting by time zone).
function formatDate(isoDate) {
  const parts = String(isoDate).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDate);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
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
    default:
      return String(value);
  }
}

function showToast(message, isError = false) {
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("visible"), 3500);
}

function debounce(callback, delay) {
  let timer;
  return function debounced() {
    clearTimeout(timer);
    timer = setTimeout(callback, delay);
  };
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

// How many of the fillable fields have something in them.
function countFilledFields(article) {
  const fillable = ALL_FIELDS.filter((field) => field.type !== "checkbox");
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
    state.selectedId = null;
    passwordInput.value = "";
  }
}

// ---------- Loading and filtering articles ----------

async function refreshArticles() {
  try {
    state.articles = await state.backend.loadArticles(state.user.uid);
  } catch (error) {
    state.articles = [];
    showToast("Couldn't load your articles. Check your connection and the Firestore rules.", true);
  }
  render();
}

// Everything typed into an article, joined into one lowercase string for searching.
// Checkboxes and priority are left out so searching "no" or "3" doesn't match them.
function articleSearchText(article) {
  return ALL_FIELDS.filter((field) => field.type !== "checkbox" && field.type !== "priority")
    .map((field) => displayText(field, article[field.key]))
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
  const rereadOnly = rereadFilter.checked;

  return state.articles
    .filter((article) => {
      if (selectedTag && !(article.tags || []).includes(selectedTag)) return false;
      if (rereadOnly && !article.reread) return false;
      if (searchText && !articleSearchText(article).includes(searchText)) return false;
      return true;
    })
    .sort(compareArticles(sortSelect.value));
}

function clearFilters() {
  searchInput.value = "";
  tagFilter.value = "";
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
  if (window.matchMedia("(max-width: 900px)").matches) {
    detailPane.scrollIntoView({ behavior: "smooth", block: "start" });
  }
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
    const link = createElement("a", "text-link", "Open article");
    link.href = article.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    citation.appendChild(link);
  }
  detailPane.appendChild(citation);

  // Priority, reread flag, and how complete the entry is
  const meta = createElement("div", "detail-meta");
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

  // Every other field, grouped
  FIELD_GROUPS.forEach((group) => {
    if (group.hideInDetail) return;
    const fields = group.fields.filter((field) => !field.hideInDetail);
    if (fields.length === 0) return;

    const section = createElement("section", "detail-section");
    section.appendChild(createElement("h3", null, group.title));
    const list = createElement("dl", "detail-fields");

    fields.forEach((field) => {
      const item = createElement("div", field.type === "textarea" ? "detail-item wide" : "detail-item");
      item.appendChild(createElement("dt", null, field.label));
      const value = article[field.key];
      const definition = createElement("dd");

      if (isEmptyValue(value)) {
        definition.textContent = "Not filled in";
        definition.classList.add("not-filled");
      } else if (field.type === "url" && isSafeUrl(value)) {
        const link = createElement("a", "text-link", value);
        link.href = value;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        definition.appendChild(link);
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
    const header = createElement("th", null, FIELDS_BY_KEY[key].shortLabel || FIELDS_BY_KEY[key].label);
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
        open.addEventListener("click", () => {
          state.selectedId = article.id;
          setView("list");
          render();
        });
        cell.appendChild(open);
      } else {
        cell.appendChild(createElement("div", "cell-clamp", displayText(field, article[key])));
      }
      row.appendChild(cell);
    });
    tableBody.appendChild(row);
  });
}

function setView(view) {
  state.view = view;
  listView.hidden = view !== "list";
  tableView.hidden = view !== "table";
  listViewButton.setAttribute("aria-pressed", String(view === "list"));
  tableViewButton.setAttribute("aria-pressed", String(view === "table"));
}

// ---------- The add / edit form ----------

function createFormInput(field) {
  const id = `field-${field.key}`;
  const isWide = field.type === "textarea" || field.type === "tags";
  const wrapper = createElement("div", isWide ? "form-field wide" : "form-field");

  if (field.type === "checkbox") {
    const label = createElement("label", "checkbox-field");
    const input = createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.name = field.key;
    label.appendChild(input);
    label.appendChild(document.createTextNode(field.label));
    wrapper.appendChild(label);
    return wrapper;
  }

  const label = createElement("label", null, field.label);
  label.htmlFor = id;
  wrapper.appendChild(label);

  let input;
  if (field.type === "textarea") {
    input = createElement("textarea");
    input.rows = 3;
  } else if (field.type === "select") {
    input = createElement("select");
    input.appendChild(new Option("Choose one", ""));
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

function fillForm(article) {
  articleForm.reset();
  if (!article) return;

  ALL_FIELDS.forEach((field) => {
    const input = articleForm.elements[field.key];
    const value = article[field.key];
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
  articleForm.elements.authors.focus();
}

async function handleSave(event) {
  event.preventDefault();
  saveButton.disabled = true;
  saveButton.textContent = "Saving";

  try {
    const data = readForm();
    const existing = state.articles.find((article) => article.id === state.editingId);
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
    await state.backend.deleteArticle(state.user.uid, state.editingId);
    state.articles = state.articles.filter((article) => article.id !== state.editingId);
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

function csvCell(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function exportCsv() {
  if (state.articles.length === 0) {
    showToast("Add an article before exporting.", true);
    return;
  }

  const headerRow = ALL_FIELDS.map((field) => csvCell(field.label)).join(",");
  const dataRows = state.articles.map((article) =>
    ALL_FIELDS.map((field) => {
      const value = article[field.key];
      if (field.type === "tags") return csvCell((value || []).join("; "));
      if (field.type === "checkbox") return csvCell(value ? "Yes" : "No");
      return csvCell(isEmptyValue(value) ? "" : value);
    }).join(",")
  );

  // The leading ﻿ lets Excel read accented characters correctly.
  const csv = "﻿" + [headerRow, ...dataRows].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "literature-review-articles.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast("Exported as CSV");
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
  sortSelect.addEventListener("change", render);
  rereadFilter.addEventListener("change", render);

  listViewButton.addEventListener("click", () => setView("list"));
  tableViewButton.addEventListener("click", () => setView("table"));
  addButton.addEventListener("click", () => openDialog(null));
  exportButton.addEventListener("click", exportCsv);

  articleForm.addEventListener("submit", handleSave);
  deleteButton.addEventListener("click", handleDelete);
  cancelButton.addEventListener("click", () => articleDialog.close());
  articleDialog.addEventListener("close", resetDeleteButton);

  window.addEventListener("resize", debounce(redrawContours, 200));
}

async function start() {
  versionNote.textContent = TOOL_VERSION_LABEL;
  document.title = `Literature Review Tool, ${TOOL_VERSION_LABEL}`;
  demoBlock.hidden = !DEMO_USERNAME;

  buildForm();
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
