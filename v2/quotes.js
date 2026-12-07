// quotes.js
//
// Quotes and page notes. Each article has a list of quotes, and each quote has:
//   text     the words, copied exactly
//   page     where they are ("14", "pp. 14-15")
//   comment  why it matters, in the person's own words
//
// The list is stored as an array inside the article document, so it needs no
// extra collection or Firestore rule.
//
// This file holds everything about quotes: the add/remove rows in the form,
// the list in the detail view, and the plain-text form used by search and CSV.

import { createElement } from "./helpers.js";

const MAX_QUOTE_FIELD_LENGTH = 5000;

// ---------- Cleaning ----------

function cleanQuoteText(value) {
  if (typeof value === "string") return value.trim().slice(0, MAX_QUOTE_FIELD_LENGTH);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

// Forces anything into a list of { text, page, comment }, and drops quotes
// that are completely empty. Used for data from the database, the form and
// imported files, so the rest of the app can trust the shape.
export function cleanQuotes(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => typeof item === "object" && item !== null)
    .map((item) => ({
      text: cleanQuoteText(item.text),
      page: cleanQuoteText(item.page),
      comment: cleanQuoteText(item.comment),
    }))
    .filter((quote) => quote.text !== "" || quote.page !== "" || quote.comment !== "");
}

// ---------- Plain text ----------

// One quote as a line of text: "The words" (p. 14) - my comment
function quoteToText(quote) {
  const parts = [];
  if (quote.text) parts.push(`"${quote.text}"`);
  if (quote.page) parts.push(`(${/^pp?\./i.test(quote.page) ? quote.page : `p. ${quote.page}`})`);
  const line = parts.join(" ");
  if (!quote.comment) return line;
  return line ? `${line} - ${quote.comment}` : quote.comment;
}

// All quotes in one string, for search and for one CSV cell.
export function quotesToText(quotes) {
  return cleanQuotes(quotes).map(quoteToText).join(" | ");
}

// ---------- The detail view ----------

export function renderQuotesList(quotes) {
  const list = createElement("ul", "quote-list");
  cleanQuotes(quotes).forEach((quote) => {
    const item = createElement("li", "quote-item");
    if (quote.text) item.appendChild(createElement("blockquote", "quote-text", quote.text));
    if (quote.page) item.appendChild(createElement("p", "quote-page", /^pp?\./i.test(quote.page) ? quote.page : `p. ${quote.page}`));
    if (quote.comment) item.appendChild(createElement("p", "quote-comment", quote.comment));
    list.appendChild(item);
  });
  return list;
}

// ---------- The form ----------
//
// The editor is one container element. The functions below fill it from, and
// read it back into, an array of quotes. Rows are plain inputs without names,
// so the browser never submits them by themselves; readQuotesEditor collects them.

function renumberRows(container) {
  const rows = container.querySelectorAll(".quote-row");
  rows.forEach((row, index) => {
    row.querySelector(".quote-row-title").textContent = `Quote ${index + 1}`;
    row.querySelector(".quote-remove").setAttribute("aria-label", `Remove quote ${index + 1}`);
  });
  container.querySelector(".quote-empty").hidden = rows.length > 0;
}

function createQuoteRow(container, quote) {
  const row = createElement("div", "quote-row");

  const header = createElement("div", "quote-row-header");
  header.appendChild(createElement("span", "quote-row-title"));
  const removeButton = createElement("button", "button quote-remove", "Remove");
  removeButton.type = "button";
  removeButton.addEventListener("click", () => {
    row.remove();
    renumberRows(container);
  });
  header.appendChild(removeButton);
  row.appendChild(header);

  const textBox = createElement("textarea", "quote-input-text");
  textBox.rows = 2;
  textBox.value = quote.text;
  textBox.setAttribute("aria-label", "Quote text");
  textBox.placeholder = "The quote, exactly as written";
  row.appendChild(textBox);

  const lower = createElement("div", "quote-row-lower");
  const pageInput = createElement("input", "quote-input-page");
  pageInput.type = "text";
  pageInput.value = quote.page;
  pageInput.maxLength = 30;
  pageInput.setAttribute("aria-label", "Page number");
  pageInput.placeholder = "Page, e.g. 14";
  lower.appendChild(pageInput);

  const commentInput = createElement("textarea", "quote-input-comment");
  commentInput.rows = 2;
  commentInput.value = quote.comment;
  commentInput.setAttribute("aria-label", "My comment");
  commentInput.placeholder = "My comment: why this matters";
  lower.appendChild(commentInput);
  row.appendChild(lower);

  container.querySelector(".quote-rows").appendChild(row);
  renumberRows(container);
  return row;
}

export function createQuotesEditor(field) {
  const container = createElement("div", "quotes-editor");
  container.dataset.fieldKey = field.key;
  container.appendChild(createElement("p", "quote-empty", "No quotes yet."));
  container.appendChild(createElement("div", "quote-rows"));

  const addButton = createElement("button", "button", "Add quote");
  addButton.type = "button";
  addButton.addEventListener("click", () => {
    const row = createQuoteRow(container, { text: "", page: "", comment: "" });
    row.querySelector("textarea").focus();
  });
  container.appendChild(addButton);
  return container;
}

export function fillQuotesEditor(container, quotes) {
  container.querySelector(".quote-rows").replaceChildren();
  cleanQuotes(quotes).forEach((quote) => createQuoteRow(container, quote));
  renumberRows(container);
}

export function readQuotesEditor(container) {
  const quotes = [...container.querySelectorAll(".quote-row")].map((row) => ({
    text: row.querySelector(".quote-input-text").value,
    page: row.querySelector(".quote-input-page").value,
    comment: row.querySelector(".quote-input-comment").value,
  }));
  return cleanQuotes(quotes);
}
