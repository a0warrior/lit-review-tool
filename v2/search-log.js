// search-log.js
//
// The Search log view: a record of each literature search you ran (so the
// search can be described and repeated), plus your inclusion and exclusion
// criteria.
//
// Searches are stored in users/{uid}/searchLog/{id}, one document each.
// The criteria are one document: users/{uid}/settings/criteria.
//
// SEARCH_LOG_FIELDS plays the same part for the search log that fields.js plays
// for articles: the form, the cards and the backup all follow it.
//
// Field options: key, label, type (date | text | textarea | number), required,
// placeholder, hint, wide (spans both columns in the form).

import { createElement, isEmptyValue, formatDate, todayIsoDate } from "./helpers.js";

export const SEARCH_LOG_FIELDS = [
  { key: "date", label: "Date searched", type: "date", required: true },
  {
    key: "source",
    label: "Database or source",
    type: "text",
    required: true,
    placeholder: "e.g. Scopus, Google Scholar, library catalogue",
  },
  {
    key: "terms",
    label: "Search terms",
    type: "textarea",
    required: true,
    wide: true,
    placeholder: '"urban heat" AND (vegetation OR "green space")',
    hint: "Copy the exact search string, so you could run it again.",
  },
  {
    key: "limits",
    label: "Filters or limits used",
    type: "textarea",
    wide: true,
    placeholder: "e.g. 2015 to 2025, English, peer-reviewed",
  },
  { key: "resultsCount", label: "Number of results", shortLabel: "Results", type: "number" },
  { key: "screenedCount", label: "Number screened", shortLabel: "Screened", type: "number" },
  { key: "notes", label: "Notes", type: "textarea", wide: true },
];

const MAX_TEXT_LENGTH = 20000;

// ---------- Cleaning ----------

function cleanText(value) {
  if (typeof value === "string") return value.trim().slice(0, MAX_TEXT_LENGTH);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function cleanCount(value) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : "";
}

// Forces anything into a search log entry ready to save. Returns null if it has
// no usable search terms or source (an empty row isn't worth keeping).
export function cleanSearchEntry(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const entry = {};
  SEARCH_LOG_FIELDS.forEach((field) => {
    if (field.type === "number") {
      entry[field.key] = cleanCount(raw[field.key]);
    } else if (field.type === "date") {
      const text = cleanText(raw[field.key]);
      entry[field.key] = /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
    } else {
      entry[field.key] = cleanText(raw[field.key]);
    }
  });
  if (entry.terms === "" && entry.source === "") return null;

  const createdAt = Number(raw.createdAt);
  entry.createdAt = Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now();
  entry.updatedAt = Date.now();
  return entry;
}

export function cleanCriteria(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const criteria = { inclusion: cleanText(raw.inclusion), exclusion: cleanText(raw.exclusion) };
  if (criteria.inclusion === "" && criteria.exclusion === "") return null;
  return criteria;
}

// ---------- Ordering and duplicates ----------

// Newest first: by the date searched, then by when the entry was made.
export function sortSearchLog(entries) {
  return [...entries].sort((a, b) => {
    const byDate = String(b.date || "").localeCompare(String(a.date || ""));
    if (byDate !== 0) return byDate;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

// What makes two entries "the same search": the day, the source and the terms.
export function searchEntryKey(entry) {
  const squash = (text) => String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  return `${entry.date || ""}|${squash(entry.source)}|${squash(entry.terms)}`;
}

// ---------- The entry form ----------

function createEntryInput(field) {
  const id = `search-field-${field.key}`;
  const wrapper = createElement("div", field.wide ? "form-field wide" : "form-field");
  const label = createElement("label", null, field.label);
  label.htmlFor = id;
  wrapper.appendChild(label);

  let input;
  if (field.type === "textarea") {
    input = createElement("textarea");
    input.rows = 3;
  } else {
    input = createElement("input");
    input.type = field.type;
    if (field.type === "number") {
      input.min = "0";
      input.step = "1";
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

export function buildEntryForm(container) {
  container.replaceChildren();
  const grid = createElement("div", "field-grid");
  SEARCH_LOG_FIELDS.forEach((field) => grid.appendChild(createEntryInput(field)));
  container.appendChild(grid);
}

// entry is null for a new search, which starts with today's date.
export function fillEntryForm(form, entry) {
  form.reset();
  SEARCH_LOG_FIELDS.forEach((field) => {
    const value = entry ? entry[field.key] : field.key === "date" ? todayIsoDate() : "";
    form.elements[field.key].value = isEmptyValue(value) ? "" : String(value);
  });
}

export function readEntryForm(form) {
  const raw = {};
  SEARCH_LOG_FIELDS.forEach((field) => {
    raw[field.key] = form.elements[field.key].value;
  });
  return cleanSearchEntry(raw);
}

// ---------- The cards ----------

function addDetail(list, label, value) {
  const item = createElement("div", "detail-item");
  item.appendChild(createElement("dt", null, label));
  const definition = createElement("dd");
  if (isEmptyValue(value)) {
    definition.textContent = "Not filled in";
    definition.classList.add("not-filled");
  } else {
    definition.textContent = String(value);
  }
  item.appendChild(definition);
  list.appendChild(item);
}

export function renderSearchLogList(container, entries, { onEdit }) {
  container.replaceChildren();
  if (entries.length === 0) {
    container.appendChild(createElement("p", "list-empty", "No searches logged yet. Add one each time you search a database."));
    return;
  }

  sortSearchLog(entries).forEach((entry) => {
    const card = createElement("li", "search-card");
    card.dataset.id = entry.id;

    const header = createElement("div", "search-card-header");
    const heading = createElement("h3", "search-card-title");
    heading.appendChild(createElement("span", "search-card-source", entry.source || "Unnamed source"));
    heading.appendChild(createElement("span", "search-card-date", entry.date ? formatDate(entry.date) : "No date"));
    header.appendChild(heading);
    const editButton = createElement("button", "button", "Edit");
    editButton.type = "button";
    editButton.setAttribute("aria-label", `Edit search of ${entry.source || "unnamed source"}`);
    editButton.addEventListener("click", () => onEdit(entry));
    header.appendChild(editButton);
    card.appendChild(header);

    const list = createElement("dl", "search-card-fields");
    const terms = createElement("div", "detail-item wide");
    terms.appendChild(createElement("dt", null, "Search terms"));
    terms.appendChild(createElement("dd", "search-terms", entry.terms || "Not filled in"));
    list.appendChild(terms);
    addDetail(list, "Filters or limits", entry.limits);

    const counts = [];
    if (entry.resultsCount !== "" && entry.resultsCount !== undefined) counts.push(`${entry.resultsCount} results`);
    if (entry.screenedCount !== "" && entry.screenedCount !== undefined) counts.push(`${entry.screenedCount} screened`);
    addDetail(list, "Results and screening", counts.join(", "));
    if (!isEmptyValue(entry.notes)) {
      const notes = createElement("div", "detail-item wide");
      notes.appendChild(createElement("dt", null, "Notes"));
      notes.appendChild(createElement("dd", null, entry.notes));
      list.appendChild(notes);
    }
    card.appendChild(list);
    container.appendChild(card);
  });
}

// ---------- The criteria card ----------

// criteria   { inclusion, exclusion } or null
// onSave     async (criteria) => void; throws if saving fails
export function renderCriteria(container, criteria, { onSave }) {
  container.replaceChildren();

  const heading = createElement("h3", null, "Inclusion and exclusion criteria");
  container.appendChild(heading);
  container.appendChild(
    createElement("p", "field-hint", "The rules you use to decide whether an article belongs in your review. Saved when you click out of a box.")
  );

  const grid = createElement("div", "criteria-grid");
  const boxes = {};
  const saved = { inclusion: (criteria && criteria.inclusion) || "", exclusion: (criteria && criteria.exclusion) || "" };

  [
    ["inclusion", "Include an article if…", "e.g. peer-reviewed; published 2015 or later; studies urban areas"],
    ["exclusion", "Exclude an article if…", "e.g. opinion pieces; not in English; no original data"],
  ].forEach(([key, labelText, placeholder]) => {
    const wrapper = createElement("div", "form-field");
    const label = createElement("label", null, labelText);
    label.htmlFor = `criteria-${key}`;
    wrapper.appendChild(label);
    const box = createElement("textarea");
    box.id = `criteria-${key}`;
    box.rows = 5;
    box.value = saved[key];
    box.placeholder = placeholder;
    wrapper.appendChild(box);
    grid.appendChild(wrapper);
    boxes[key] = box;
  });
  container.appendChild(grid);

  const status = createElement("p", "theme-save-status");
  status.setAttribute("role", "status");
  container.appendChild(status);

  async function saveIfChanged() {
    const current = { inclusion: boxes.inclusion.value, exclusion: boxes.exclusion.value };
    if (current.inclusion === saved.inclusion && current.exclusion === saved.exclusion) return;
    status.className = "theme-save-status";
    status.textContent = "Saving…";
    try {
      await onSave(current);
      saved.inclusion = current.inclusion;
      saved.exclusion = current.exclusion;
      status.classList.add("saved");
      status.textContent = "Saved";
    } catch (error) {
      status.classList.add("failed");
      status.textContent = "Couldn't save. Check your connection and the Firestore rules, then click out of the box again.";
    }
  }
  boxes.inclusion.addEventListener("blur", saveIfChanged);
  boxes.exclusion.addEventListener("blur", saveIfChanged);
}
