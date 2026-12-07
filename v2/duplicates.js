// duplicates.js
//
// Decides whether an article is probably one you already have.
// Used when importing a backup, and (in the add form) before saving a new article.
//
// Two articles count as the same if either is true:
//   1. They have the same DOI.
//   2. They have the same title (ignoring capitals and punctuation) and the
//      same year. If one of them has no year, the title alone decides, because
//      a missing year is more likely forgetfulness than a different article.

import { isEmptyValue } from "./helpers.js";
import { normalizeDoi } from "./doi.js";

// Lowercase, no punctuation, single spaces. "Hello, World!" and "hello world" match.
export function normalizeTitle(text) {
  if (isEmptyValue(text)) return "";
  return String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeYear(value) {
  return isEmptyValue(value) ? "" : String(value).trim();
}

// Returns the existing article that looks like the same one, or null.
export function findDuplicateArticle(candidate, existingArticles) {
  const candidateDoi = normalizeDoi(candidate.doi || "");
  const candidateTitle = normalizeTitle(candidate.title);
  const candidateYear = normalizeYear(candidate.year);

  for (const existing of existingArticles) {
    if (candidateDoi !== "" && candidateDoi === normalizeDoi(existing.doi || "")) {
      return existing;
    }

    if (candidateTitle !== "" && candidateTitle === normalizeTitle(existing.title)) {
      const existingYear = normalizeYear(existing.year);
      const yearsAgree = candidateYear === "" || existingYear === "" || candidateYear === existingYear;
      if (yearsAgree) return existing;
    }
  }
  return null;
}

// A short description for the warning dialog, such as: Smith, J. (2020). A title
export function describeArticle(article) {
  const authors = isEmptyValue(article.authors) ? "No authors" : article.authors;
  const year = isEmptyValue(article.year) ? "n.d." : article.year;
  return `${authors} (${year}). ${article.title || "Untitled"}`;
}
