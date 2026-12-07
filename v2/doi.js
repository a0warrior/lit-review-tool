// doi.js
//
// Everything about DOIs: cleaning what a person pastes, asking Crossref about
// it, and turning Crossref's answer into our own fields.
//
// Crossref's public API is free and needs no key. We send no personal details
// to it (Crossref offers a "polite pool" for people who include an email
// address; we deliberately do not, so nothing about the user leaves the app).

import { PUBLICATION_TYPES } from "./fields.js";

const CROSSREF_WORKS_URL = "https://api.crossref.org/works/";
const REQUEST_TIMEOUT_MS = 15000;

// A DOI is "10.", four to nine digits, a slash, then almost any characters.
const DOI_PATTERN = /10\.\d{4,9}\/[^\s"<>]+/i;

// ---------- Cleaning pasted DOIs ----------

function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    return text;
  }
}

function countCharacter(text, character) {
  return text.split(character).length - 1;
}

// Removes punctuation that belongs to the sentence around a DOI, not to the DOI.
// A closing bracket is only removed when it has no opening bracket to match,
// because some real DOIs end in ")".
function trimTrailingPunctuation(doi) {
  let result = doi;
  let changed = true;
  while (changed) {
    changed = false;
    if (/[.,;:'"]$/.test(result)) {
      result = result.slice(0, -1);
      changed = true;
    } else if (result.endsWith(")") && countCharacter(result, ")") > countCharacter(result, "(")) {
      result = result.slice(0, -1);
      changed = true;
    } else if (result.endsWith("]") && countCharacter(result, "]") > countCharacter(result, "[")) {
      result = result.slice(0, -1);
      changed = true;
    }
  }
  return result;
}

// Accepts a bare DOI ("10.1000/xyz"), "doi:10.1000/xyz", or a link such as
// "https://doi.org/10.1000/xyz". Returns the bare DOI, or "" if there isn't one.
export function extractDoi(text) {
  if (typeof text !== "string") return "";
  const trimmed = text.trim();
  if (trimmed === "") return "";

  // For a web link, look only at the path: this drops "?utm_source=..." and "#section".
  let searchIn = trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol === "http:" || url.protocol === "https:") {
      searchIn = safeDecode(url.pathname);
    }
  } catch (error) {
    // Not a link, so it is a bare DOI. Decode %2F only, which is what links use for "/".
    if (/%2f/i.test(trimmed)) searchIn = safeDecode(trimmed);
  }

  const match = searchIn.match(DOI_PATTERN);
  return match ? trimTrailingPunctuation(match[0]) : "";
}

// The form DOIs are compared in: bare and lowercase (DOIs are not case sensitive).
export function normalizeDoi(text) {
  return extractDoi(text).toLowerCase();
}

// ---------- Asking Crossref ----------

// kind is one of: "network", "timeout", "not-found", "server".
export class CrossrefError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

export function describeCrossrefError(error) {
  switch (error && error.kind) {
    case "not-found":
      return "Crossref has no record of that DOI. Check it for typos. Some DOIs (for example from other registries) aren't in Crossref.";
    case "timeout":
      return "Crossref took too long to answer. Try again in a moment.";
    case "network":
      return "Couldn't reach Crossref. Check your internet connection and try again.";
    default:
      return "Crossref returned an error. Try again later, or fill in the details by hand.";
  }
}

// Returns Crossref's description of the work (its "message" object).
export async function fetchCrossrefWork(doi) {
  // Encode each part of the DOI but keep the slashes, which Crossref expects as-is.
  const encodedDoi = doi.split("/").map(encodeURIComponent).join("/");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(CROSSREF_WORKS_URL + encodedDoi, { signal: controller.signal });
  } catch (error) {
    if (error && error.name === "AbortError") {
      throw new CrossrefError("timeout", "Crossref timed out.");
    }
    throw new CrossrefError("network", "Could not reach Crossref.");
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 404) throw new CrossrefError("not-found", "DOI not found.");
  if (!response.ok) throw new CrossrefError("server", `Crossref answered with status ${response.status}.`);

  let body;
  try {
    body = await response.json();
  } catch (error) {
    throw new CrossrefError("server", "Crossref's answer could not be read.");
  }
  if (!body || typeof body.message !== "object" || body.message === null) {
    throw new CrossrefError("server", "Crossref's answer had an unexpected shape.");
  }
  return body.message;
}

// ---------- Turning Crossref's answer into our fields ----------

// Crossref's "type" values, grouped into the choices in PUBLICATION_TYPES.
// Anything not listed becomes "Other", which is the closest honest option.
const CROSSREF_TYPE_TO_PUBLICATION_TYPE = {
  "journal-article": "Journal article",
  "journal-issue": "Journal article",
  "journal-volume": "Journal article",
  journal: "Journal article",
  "posted-content": "Journal article", // preprints: closest to a journal article
  "book-chapter": "Book chapter",
  "book-section": "Book chapter",
  "book-part": "Book chapter",
  "reference-entry": "Book chapter",
  book: "Book",
  monograph: "Book",
  "edited-book": "Book",
  "reference-book": "Book",
  "book-set": "Book",
  "book-series": "Book",
  "proceedings-article": "Conference paper",
  proceedings: "Conference paper",
  "proceedings-series": "Conference paper",
  report: "Report",
  "report-component": "Report",
  "report-series": "Report",
  standard: "Report",
  "standard-series": "Report",
  dissertation: "Thesis or dissertation",
};

export function mapCrossrefType(crossrefType) {
  const mapped = CROSSREF_TYPE_TO_PUBLICATION_TYPE[crossrefType] || "Other";
  // Guard against fields.js being edited so a choice no longer exists.
  return PUBLICATION_TYPES.includes(mapped) ? mapped : PUBLICATION_TYPES[PUBLICATION_TYPES.length - 1];
}

// Crossref titles can contain tags ("<i>Homo</i>", "<jats:italic>") and entities
// ("&amp;"). Remove the tags, decode the entities, and tidy the spaces.
// The result is only ever shown with textContent, never as HTML.
function cleanCrossrefText(text) {
  if (typeof text !== "string") return "";
  const withoutTags = text.replace(/<[^>]*>/g, "");
  const decoded = new DOMParser().parseFromString(withoutTags, "text/html").documentElement.textContent;
  return decoded.replace(/\s+/g, " ").trim();
}

function firstOf(list) {
  return Array.isArray(list) && list.length > 0 ? list[0] : "";
}

// "Jean-Paul Marie" becomes "J.-P. M."
function givenNamesToInitials(givenNames) {
  return givenNames
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) =>
      part
        .split("-")
        .filter(Boolean)
        .map((piece) => `${Array.from(piece)[0].toUpperCase()}.`)
        .join("-")
    )
    .join(" ");
}

// Crossref lists authors as { given, family } (people) or { name } (organizations).
// We write them as "Last, F.; Last, F." to match the Authors field.
export function formatCrossrefAuthors(authorList) {
  if (!Array.isArray(authorList)) return "";
  return authorList
    .map((author) => {
      if (author.family) {
        const initials = author.given ? givenNamesToInitials(cleanCrossrefText(author.given)) : "";
        const family = cleanCrossrefText(author.family);
        return initials ? `${family}, ${initials}` : family;
      }
      return cleanCrossrefText(author.name || "");
    })
    .filter((text) => text !== "")
    .join("; ");
}

function getCrossrefYear(work) {
  // "issued" is the date Crossref considers the publication date; the rest are fallbacks.
  const dateKeys = ["issued", "published-print", "published-online", "published", "created"];
  for (const key of dateKeys) {
    const dateParts = work[key] && work[key]["date-parts"] && work[key]["date-parts"][0];
    if (dateParts && Number.isInteger(dateParts[0])) return dateParts[0];
  }
  return "";
}

function getCrossrefTitle(work) {
  const title = cleanCrossrefText(firstOf(work.title));
  const subtitle = cleanCrossrefText(firstOf(work.subtitle));
  if (!subtitle || title.toLowerCase().includes(subtitle.toLowerCase())) return title;
  const separator = /[.?!]$/.test(title) ? " " : ": ";
  return `${title}${separator}${subtitle}`;
}

// Where the work appeared: a journal or book title, or for books and reports,
// whoever published it.
function getCrossrefPublication(work) {
  const container = cleanCrossrefText(firstOf(work["container-title"]));
  if (container) return container;
  const eventName = work.event && cleanCrossrefText(work.event.name);
  if (eventName) return eventName;
  const institution = cleanCrossrefText(firstOf((work.institution || []).map((item) => item.name)));
  if (institution) return institution;
  return cleanCrossrefText(work.publisher);
}

// The fields Crossref can fill. Empty strings mean "Crossref did not say".
export function crossrefWorkToArticleFields(work, doi) {
  return {
    doi,
    authors: formatCrossrefAuthors(work.author),
    year: getCrossrefYear(work),
    title: getCrossrefTitle(work),
    publication: getCrossrefPublication(work),
    publicationType: mapCrossrefType(work.type),
    url: `https://doi.org/${doi}`,
  };
}
