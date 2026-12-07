// doi-import.js
//
// The "Import" button next to the DOI box in the add/edit form.
// It looks the DOI up on Crossref and copies what it finds into the form.
//
// Rule for overwriting: empty fields are always filled. A field that already
// has different text is only replaced if the person says yes.

import { ALL_FIELDS } from "./fields.js";
import { isEmptyValue, todayIsoDate } from "./helpers.js";
import { askConfirm } from "./confirm-dialog.js";
import {
  extractDoi,
  fetchCrossrefWork,
  describeCrossrefError,
  crossrefWorkToArticleFields,
} from "./doi.js";

const FIELDS_BY_KEY = Object.fromEntries(ALL_FIELDS.map((field) => [field.key, field]));

// The fields Crossref can fill, in the order they are reported.
const IMPORTED_KEYS = ["authors", "year", "title", "publication", "publicationType", "url"];

function sameText(first, second) {
  return String(first).trim().toLowerCase() === String(second).trim().toLowerCase();
}

function labelsFor(keys) {
  return keys.map((key) => FIELDS_BY_KEY[key].label);
}

// form      the add/edit <form>
// ui        { doiInput, importButton, statusElement } for the DOI box
export async function importDoiIntoForm(form, ui) {
  const { doiInput, importButton, statusElement } = ui;

  function setStatus(kind, message) {
    statusElement.textContent = message;
    statusElement.className = `import-status ${kind}`;
    importButton.disabled = kind === "loading";
  }

  const doi = extractDoi(doiInput.value);
  if (!doi) {
    setStatus(
      "error",
      "That doesn't look like a DOI. A DOI starts with 10. and contains a slash, like 10.1000/xyz123. You can also paste a https://doi.org/ link."
    );
    doiInput.focus();
    return;
  }

  setStatus("loading", "Looking up the DOI on Crossref…");

  let incoming;
  try {
    const work = await fetchCrossrefWork(doi);
    incoming = crossrefWorkToArticleFields(work, doi);
  } catch (error) {
    setStatus("error", describeCrossrefError(error));
    return;
  }

  // Which fields have something different in them already?
  const conflictKeys = IMPORTED_KEYS.filter((key) => {
    const current = form.elements[key].value;
    return !isEmptyValue(incoming[key]) && !isEmptyValue(current) && !sameText(current, incoming[key]);
  });

  let overwriteConflicts = false;
  if (conflictKeys.length > 0) {
    overwriteConflicts = await askConfirm({
      title: "Replace what you've already typed?",
      message: "These fields already have text that is different from what Crossref has:",
      details: labelsFor(conflictKeys),
      confirmLabel: "Replace with Crossref's",
      cancelLabel: "Keep mine",
    });
  }

  const filledKeys = [];
  const missingKeys = [];
  IMPORTED_KEYS.forEach((key) => {
    if (isEmptyValue(incoming[key])) {
      missingKeys.push(key);
      return;
    }
    const input = form.elements[key];
    const isEmpty = isEmptyValue(input.value);
    const isReplaceable = overwriteConflicts && conflictKeys.includes(key);
    if (isEmpty || isReplaceable) {
      input.value = String(incoming[key]);
      filledKeys.push(key);
    }
  });

  // Show the DOI itself in its clean form, even if a link was pasted.
  doiInput.value = doi;

  // "Date accessed" is when the person looked at the source. Fill it with today
  // only if it is empty; never replace a date the person already wrote down.
  const dateInput = form.elements.dateAccessed;
  if (isEmptyValue(dateInput.value)) {
    dateInput.value = todayIsoDate();
    filledKeys.push("dateAccessed");
  }

  const parts = [];
  if (filledKeys.length > 0) {
    parts.push(`Imported from Crossref: ${labelsFor(filledKeys).join(", ")}.`);
  } else {
    parts.push("Nothing to change: the fields already match Crossref.");
  }
  if (missingKeys.length > 0) {
    parts.push(`Crossref had no ${labelsFor(missingKeys).join(", ").toLowerCase()}, so fill that in yourself.`);
  }
  parts.push("Check each field against the article before saving.");
  setStatus("success", parts.join(" "));
}
