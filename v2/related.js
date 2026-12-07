// related.js
//
// Related articles. Each article can point at other articles in the list by
// their ids (the "relatedIds" field). The link goes one way: if A lists B, A
// shows B, but B doesn't automatically show A.
//
// Ids are only ever used to look an article up in the loaded list, never put
// into HTML or into a URL, so a stale or odd id can do no harm: it just finds
// nothing and is skipped.

import { createElement, isEmptyValue } from "./helpers.js";

// ---------- Cleaning ----------

// A list of unique, non-empty id strings. Used for stored data and imported files.
export function cleanRelatedIds(value) {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((id) => typeof id === "string" && id.trim() !== "").map((id) => id.trim());
  return [...new Set(ids)];
}

// ---------- Looking articles up ----------

// The related articles that still exist, in the order they were picked.
// An id whose article was deleted is skipped quietly.
export function findRelatedArticles(article, allArticles) {
  const byId = new Map(allArticles.map((other) => [other.id, other]));
  return cleanRelatedIds(article.relatedIds)
    .map((id) => byId.get(id))
    .filter((other) => other !== undefined && other.id !== article.id);
}

// When an article is deleted, the other articles that listed it. The caller
// saves them again without that id.
export function articlesPointingAt(deletedId, allArticles) {
  return allArticles.filter((other) => other.id !== deletedId && cleanRelatedIds(other.relatedIds).includes(deletedId));
}

// ---------- The detail view ----------

export function renderRelatedList(relatedArticles, onOpenArticle) {
  const list = createElement("ul", "related-list");
  relatedArticles.forEach((article) => {
    const item = createElement("li");
    const open = createElement("button", "link-button", article.title || "Untitled");
    open.type = "button";
    open.addEventListener("click", () => onOpenArticle(article.id));
    item.appendChild(open);

    const byline = [article.authors, article.year].filter((part) => !isEmptyValue(part)).join(", ");
    if (byline) item.appendChild(createElement("span", "related-byline", byline));
    list.appendChild(item);
  });
  return list;
}

// ---------- The form picker ----------
//
// A scrollable list of check boxes, one per other article, with a small filter
// box. (A plain <select multiple> needs Ctrl-click, which is easy to get wrong,
// and is awkward on a phone.)

export function createRelatedPicker(field) {
  const container = createElement("div", "related-picker");
  container.dataset.fieldKey = field.key;

  const filter = createElement("input", "related-filter");
  filter.type = "search";
  filter.placeholder = "Filter your articles by title";
  filter.setAttribute("aria-label", "Filter the list of articles by title");
  filter.addEventListener("input", () => {
    const text = filter.value.trim().toLowerCase();
    container.querySelectorAll(".related-option").forEach((option) => {
      option.hidden = text !== "" && !option.dataset.title.includes(text);
    });
  });
  container.appendChild(filter);

  container.appendChild(createElement("p", "related-empty", "You have no other articles yet."));
  container.appendChild(createElement("div", "related-options"));
  return container;
}

// otherArticles   every article except the one being edited
// selectedIds     ids already chosen
export function fillRelatedPicker(container, otherArticles, selectedIds) {
  const chosen = new Set(cleanRelatedIds(selectedIds));
  const options = container.querySelector(".related-options");
  options.replaceChildren();
  container.querySelector(".related-filter").value = "";
  container.querySelector(".related-filter").hidden = otherArticles.length < 6;
  container.querySelector(".related-empty").hidden = otherArticles.length > 0;
  options.hidden = otherArticles.length === 0;

  [...otherArticles]
    .sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")))
    .forEach((article) => {
      const label = createElement("label", "related-option");
      label.dataset.title = String(article.title || "Untitled").toLowerCase();
      const box = createElement("input");
      box.type = "checkbox";
      box.value = article.id;
      box.checked = chosen.has(article.id);
      label.appendChild(box);

      const text = createElement("span", "related-option-text");
      text.appendChild(createElement("span", "related-option-title", article.title || "Untitled"));
      const byline = [article.authors, article.year].filter((part) => !isEmptyValue(part)).join(", ");
      if (byline) text.appendChild(createElement("span", "related-option-byline", byline));
      label.appendChild(text);
      options.appendChild(label);
    });
}

export function readRelatedPicker(container) {
  return [...container.querySelectorAll(".related-options input:checked")].map((box) => box.value);
}
