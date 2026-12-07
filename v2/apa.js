// apa.js
//
// Builds an APA 7 reference from what is recorded about an article.
//
// buildApaSegments() returns a list of { text, italic } pieces so the detail
// view can show the reference with italics. apaSegmentsToText() joins them into
// plain text, which is what gets copied to the clipboard (plain text can't
// carry italics, so the person has to italicize in their document).
//
// This is a helper, not a replacement for the APA manual. It does not know
// volume, issue or page numbers, and it cannot change a title to sentence case.

import { isEmptyValue, isSafeUrl, formatDate } from "./helpers.js";
import { extractDoi } from "./doi.js";

// ---------- Reading the Authors field ----------

// "F." or "F. M." or "J.-P." or "FM": one or more capital letters with optional dots.
const INITIALS_PATTERN = /^(?:\p{Lu}\.?[-\s]*)+$/u;

// "J P" or "J.P." or "J.-P." all become "J. P." / "J.-P."
function tidyInitials(text) {
  return text
    .replace(/\p{Lu}\.?/gu, (match) => `${match[0]}.`)
    .replace(/\.(?=\p{Lu})/gu, ". ") // "F.M." becomes "F. M."
    .replace(/\s+/g, " ")
    .replace(/\.\s*-\s*/g, ".-")
    .trim();
}

// Splits the Authors text into a list of names, each like "Smith, J. K." or an
// organization such as "World Health Organization".
//
// Two ways of writing authors are understood:
//   "Smith, J.; Jones, K."   separated by semicolons (what v2 produces)
//   "Smith, J., Jones, K."   v1's example format, where commas do double duty
// Text that fits neither pattern is kept whole as one author rather than guessed at.
export function parseAuthorList(text) {
  if (isEmptyValue(text)) return [];
  const trimmed = String(text).trim();

  if (trimmed.includes(";")) {
    return trimmed
      .split(";")
      .map((name) => name.trim().replace(/^(?:&|and)\s+/i, ""))
      .filter((name) => name !== "");
  }

  const pieces = trimmed
    .split(",")
    .map((piece) => piece.trim().replace(/^(?:&|and)\s+/i, ""))
    .filter((piece) => piece !== "");

  const authors = [];
  let index = 0;
  while (index < pieces.length) {
    const next = pieces[index + 1];
    if (next !== undefined && INITIALS_PATTERN.test(next)) {
      authors.push(`${pieces[index]}, ${tidyInitials(next)}`);
      index += 2;
    } else if (pieces.length === 1) {
      authors.push(pieces[index]);
      index += 1;
    } else {
      // A comma-separated list that isn't "Last, F." pairs, such as "Smith, John".
      // Keep the whole text as one author instead of splitting it wrongly.
      return [trimmed];
    }
  }
  return authors;
}

// APA 7 author list: "A", "A, & B", "A, B, & C", and for more than 20 authors
// the first 19, an ellipsis, then the last.
export function formatApaAuthors(authors) {
  if (authors.length === 0) return "";
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return `${authors[0]}, & ${authors[1]}`;
  if (authors.length <= 20) {
    return `${authors.slice(0, -1).join(", ")}, & ${authors[authors.length - 1]}`;
  }
  return `${authors.slice(0, 19).join(", ")}, . . . ${authors[authors.length - 1]}`;
}

// ---------- Building the reference ----------

// For these types the title is the main thing, so it is italic and the
// "publication" field is shown as the publisher or site name.
const ITALIC_TITLE_TYPES = ["Book", "Report", "Thesis or dissertation", "Website"];

// For these types the source is introduced with "In".
const IN_SOURCE_TYPES = ["Book chapter", "Conference paper"];

function endWithPeriod(text) {
  return /[.?!]$/.test(text) ? text : `${text}.`;
}

export function buildApaSegments(article) {
  const segments = [];
  const add = (text, italic = false) => segments.push({ text, italic });

  const authors = formatApaAuthors(parseAuthorList(article.authors));
  const year = isEmptyValue(article.year) ? "n.d." : String(article.year).trim();
  const title = isEmptyValue(article.title) ? "" : String(article.title).trim();
  const publication = isEmptyValue(article.publication) ? "" : String(article.publication).trim();
  const type = article.publicationType || "";
  const hasItalicTitle = ITALIC_TITLE_TYPES.includes(type);

  // Adds the title. A title that already ends in ? or ! doesn't get a second period.
  function addTitle() {
    if (!title) return;
    if (hasItalicTitle) {
      add(title, true);
      if (type === "Thesis or dissertation") {
        add(` [Thesis or dissertation${publication ? `, ${publication}` : ""}]. `);
      } else {
        add(/[?!]$/.test(title) ? " " : ". ");
      }
    } else {
      add(`${endWithPeriod(title)} `);
    }
  }

  // APA puts the author first. With no author, the title moves into that spot.
  if (authors) {
    add(`${endWithPeriod(authors)} (${year}). `);
    addTitle();
  } else {
    addTitle();
    add(`(${year}). `);
  }

  // The source: a journal or book title in italics, or a publisher or site name in plain text.
  if (publication && type !== "Thesis or dissertation") {
    if (hasItalicTitle) {
      add(`${endWithPeriod(publication)} `);
    } else {
      if (IN_SOURCE_TYPES.includes(type)) add("In ");
      add(publication, true);
      add(". ");
    }
  }

  // The link: a DOI link is preferred, then the URL. Websites that change over
  // time get a "Retrieved ... from" line, as APA asks.
  const doi = extractDoi(article.doi);
  let link = "";
  if (doi) {
    link = `https://doi.org/${doi}`;
  } else if (isSafeUrl(article.url)) {
    link = String(article.url).trim();
  }
  if (link) {
    if (!doi && type === "Website" && !isEmptyValue(article.dateAccessed)) {
      add(`Retrieved ${formatDate(article.dateAccessed)}, from ${link}`);
    } else {
      add(link);
    }
  }

  // Tidy the spaces at the very end.
  const last = segments[segments.length - 1];
  if (last) last.text = last.text.trimEnd();
  return segments;
}

export function apaSegmentsToText(segments) {
  return segments.map((segment) => segment.text).join("");
}
