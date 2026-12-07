// themes.js
//
// The Themes view: articles grouped by tag, with a notes box under each group
// for drafting a synthesis ("what do these articles agree and disagree on?").
//
// An article appears under every tag it has. Articles with no tags go under
// "Untagged". Notes are saved per tag in users/{uid}/themes/{themeId}.

import { createElement, isEmptyValue } from "./helpers.js";

export const UNTAGGED_LABEL = "Untagged";

// ---------- Theme ids ----------

// A short, stable fingerprint of some text (FNV-1a hash, written in base 36).
function shortHash(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

// The id a tag's notes are stored under. Firestore ids can't contain slashes,
// so the tag is turned into letters, numbers and hyphens. Two different tags
// could produce the same slug ("C++" and "C", or "Café" and "Cafe"), so the
// slug is followed by a hash of the exact tag. The same tag always gives the
// same id. The untagged group has the fixed id "untagged".
export function themeIdForTag(tag) {
  if (isEmptyValue(tag)) return "untagged";
  const slug = String(tag)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug || "tag"}-${shortHash(String(tag))}`;
}

// ---------- Grouping ----------

// Returns a list of { tag, id, label, articles }, with tags in alphabetical order
// and the untagged group last. "tag" is null for the untagged group.
export function groupArticlesByTag(articles) {
  const byTag = new Map();
  const untagged = [];

  articles.forEach((article) => {
    const tags = Array.isArray(article.tags) ? article.tags : [];
    if (tags.length === 0) {
      untagged.push(article);
      return;
    }
    // A tag typed twice on one article should count once.
    new Set(tags).forEach((tag) => {
      if (!byTag.has(tag)) byTag.set(tag, []);
      byTag.get(tag).push(article);
    });
  });

  const groups = [...byTag.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((tag) => ({ tag, id: themeIdForTag(tag), label: tag, articles: byTag.get(tag) }));

  if (untagged.length > 0) {
    groups.push({ tag: null, id: themeIdForTag(null), label: UNTAGGED_LABEL, articles: untagged });
  }
  return groups;
}

// ---------- Drawing ----------

function createThemeCard(group, savedNotes, { onOpenArticle, onSaveNotes }) {
  const card = createElement("section", "theme-card");
  card.dataset.themeId = group.id;

  const heading = createElement("h3", "theme-card-title");
  heading.appendChild(document.createTextNode(group.label));
  const count = group.articles.length === 1 ? "1 article" : `${group.articles.length} articles`;
  heading.appendChild(createElement("span", "theme-count", count));
  card.appendChild(heading);

  const list = createElement("ul", "theme-articles");
  group.articles.forEach((article) => {
    const item = createElement("li");
    const open = createElement("button", "link-button", article.title || "Untitled");
    open.type = "button";
    open.addEventListener("click", () => onOpenArticle(article.id));
    item.appendChild(open);

    const byline = [article.authors, article.year].filter((part) => !isEmptyValue(part)).join(", ");
    if (byline) item.appendChild(createElement("span", "theme-article-byline", byline));
    list.appendChild(item);
  });
  card.appendChild(list);

  const notesId = `theme-notes-${group.id}`;
  const label = createElement("label", null, "Synthesis notes");
  label.htmlFor = notesId;
  card.appendChild(label);

  const notes = createElement("textarea", "theme-notes");
  notes.id = notesId;
  notes.rows = 5;
  notes.value = savedNotes;
  notes.placeholder = "What do these articles agree on? Where do they disagree?";
  card.appendChild(notes);

  const status = createElement("p", "theme-save-status");
  status.setAttribute("role", "status");
  card.appendChild(status);

  // Save when the person clicks or tabs away, and only if something changed.
  let lastSavedNotes = savedNotes;
  notes.addEventListener("blur", async () => {
    if (notes.value === lastSavedNotes) return;
    status.className = "theme-save-status";
    status.textContent = "Saving…";
    try {
      await onSaveNotes(group, notes.value);
      lastSavedNotes = notes.value;
      status.classList.add("saved");
      status.textContent = "Saved";
    } catch (error) {
      status.classList.add("failed");
      status.textContent = "Couldn't save. Check your connection and the Firestore rules, then click out of the box again.";
    }
  });

  return card;
}

// container   the element to fill
// groups      from groupArticlesByTag()
// notesById   { themeId: notes text }
// callbacks   onOpenArticle(articleId), onSaveNotes(group, notesText)
export function renderThemesView(container, groups, notesById, callbacks) {
  container.replaceChildren();

  if (groups.length === 0) {
    container.appendChild(createElement("p", "list-empty", "No articles to group yet. Add articles and tag them to see themes here."));
    return;
  }

  groups.forEach((group) => {
    container.appendChild(createThemeCard(group, notesById[group.id] || "", callbacks));
  });
}
