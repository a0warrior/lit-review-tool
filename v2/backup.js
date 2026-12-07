// backup.js
//
// Export everything to one JSON file, and import such a file again.
//
// Importing only ever ADDS. It never deletes or overwrites anything you already have:
//   - an article that looks like one you already have is skipped (see duplicates.js)
//   - theme notes are only added where you have no notes for that theme yet
//   - a search that matches one already in your log is skipped
//   - your criteria are only filled in if you haven't written any yet
//
// A backup file is treated as untrusted. Each article is rebuilt field by field
// from the list in fields.js, with every value forced to the right type, so
// extra or odd data in the file can't get into the database.

import { ALL_FIELDS, TOOL_VERSION_LABEL } from "./fields.js";
import { isEmptyValue } from "./helpers.js";
import { findDuplicateArticle, describeArticle } from "./duplicates.js";
import { themeIdForTag } from "./themes.js";
import { cleanQuotes } from "./quotes.js";
import { cleanRelatedIds } from "./related.js";
import { cleanSearchEntry, cleanCriteria, searchEntryKey } from "./search-log.js";

export const BACKUP_FORMAT_VERSION = 2;
const BACKUP_APP_NAME = "literature-review-tool";
const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_LENGTH = 50000;

// ---------- Export ----------

export function buildBackup({ articles, themes, searchLog = [], criteria = null }) {
  return {
    app: BACKUP_APP_NAME,
    formatVersion: BACKUP_FORMAT_VERSION,
    toolVersion: TOOL_VERSION_LABEL,
    exportedAt: new Date().toISOString(),
    articles,
    themes,
    searchLog,
    criteria,
  };
}

// ---------- Reading and checking a file ----------

export class BackupError extends Error {}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Turns the text of a file into a backup object, or throws a BackupError that
// says in plain words what is wrong with it.
export function parseBackupText(text, byteSize) {
  if (byteSize > MAX_BACKUP_BYTES) {
    throw new BackupError("That file is larger than 10 MB, so it is unlikely to be a backup from this tool.");
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new BackupError("That file isn't valid JSON. Choose a backup file made by 'Export backup (JSON)'.");
  }

  if (!isPlainObject(data)) {
    throw new BackupError("That file doesn't look like a backup: expected an object at the top level.");
  }
  if (data.app !== BACKUP_APP_NAME) {
    throw new BackupError("That file wasn't made by this tool (its 'app' stamp is missing or different).");
  }
  if (!Array.isArray(data.articles)) {
    throw new BackupError("That backup has no 'articles' list.");
  }
  // Themes and the search log are optional so that small hand-made files still work,
  // but when present they must be lists.
  for (const key of ["themes", "searchLog"]) {
    if (data[key] !== undefined && !Array.isArray(data[key])) {
      throw new BackupError(`That backup's '${key}' isn't a list.`);
    }
  }
  if (data.criteria !== undefined && data.criteria !== null && !isPlainObject(data.criteria)) {
    throw new BackupError("That backup's 'criteria' isn't an object.");
  }

  return {
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : "",
    toolVersion: typeof data.toolVersion === "string" ? data.toolVersion : "",
    articles: data.articles,
    themes: data.themes || [],
    searchLog: data.searchLog || [],
    criteria: data.criteria || null,
  };
}

// ---------- Cleaning values from the file ----------

function cleanText(value) {
  if (typeof value === "string") return value.trim().slice(0, MAX_TEXT_LENGTH);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

// Forces one value from the file into the shape its field expects.
function coerceFieldValue(field, rawValue) {
  switch (field.type) {
    case "checkbox":
      return rawValue === true;
    case "tags": {
      const list = Array.isArray(rawValue) ? rawValue : typeof rawValue === "string" ? rawValue.split(",") : [];
      return list.map(cleanText).filter((tag) => tag !== "");
    }
    case "number": {
      const number = Number(rawValue);
      return rawValue === "" || rawValue === null || !Number.isFinite(number) ? "" : number;
    }
    case "priority": {
      const number = Number(rawValue);
      return Number.isInteger(number) && number >= 1 && number <= 5 ? number : "";
    }
    case "select": {
      const text = cleanText(rawValue);
      if (field.options.includes(text)) return text;
      return field.defaultValue !== undefined ? field.defaultValue : "";
    }
    case "date": {
      const text = cleanText(rawValue);
      return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
    }
    case "quotes":
      return cleanQuotes(rawValue);
    case "articleLinks":
      return cleanRelatedIds(rawValue);
    default:
      return cleanText(rawValue);
  }
}

// Returns a clean article ready to save, or null if the entry is unusable
// (not an object, or with no title).
export function cleanImportedArticle(rawArticle) {
  if (!isPlainObject(rawArticle)) return null;

  const article = {};
  ALL_FIELDS.forEach((field) => {
    article[field.key] = coerceFieldValue(field, rawArticle[field.key]);
  });
  if (isEmptyValue(article.title)) return null;

  const createdAt = Number(rawArticle.createdAt);
  article.createdAt = Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now();
  article.updatedAt = Date.now();
  return article;
}

// ---------- Import ----------

// backend            the same object the rest of the app uses
// uid                whose data to add to
// existing           { articles, themes, searchLog, criteria } already loaded in the app
//
// Returns a report of what happened. Never throws for a single bad item:
// the item is counted under "failed" and the import carries on.
export async function importBackup(backup, { backend, uid, existing }) {
  const report = {
    articlesAdded: 0,
    articlesSkippedDuplicate: 0,
    articlesInvalid: 0,
    themesAdded: 0,
    themesSkipped: 0,
    searchEntriesAdded: 0,
    searchEntriesSkipped: 0,
    criteriaImported: false,
    criteriaSkipped: false,
    failed: 0,
    firstError: "",
    duplicateDescriptions: [],
  };

  function recordFailure(error) {
    report.failed += 1;
    if (!report.firstError) report.firstError = (error && error.message) || "Unknown error";
  }

  // Articles. Each one added is also compared against later ones in the same file.
  //
  // Related-article links are ids from the file's own account, which mean nothing
  // here. So articles are first saved without links, and "idMap" records which
  // id in the file became which id here (an article skipped as a duplicate maps
  // to the copy you already have). Then the links are translated and saved.
  const knownArticles = [...existing.articles];
  const idMap = new Map();
  const articlesWithLinks = [];
  for (const rawArticle of backup.articles) {
    const article = cleanImportedArticle(rawArticle);
    if (!article) {
      report.articlesInvalid += 1;
      continue;
    }

    const fileId = typeof rawArticle.id === "string" ? rawArticle.id : null;
    const linkedIdsInFile = article.relatedIds;
    article.relatedIds = [];

    const duplicate = findDuplicateArticle(article, knownArticles);
    if (duplicate) {
      report.articlesSkippedDuplicate += 1;
      report.duplicateDescriptions.push(describeArticle(article));
      if (fileId) idMap.set(fileId, duplicate.id);
      continue;
    }

    try {
      const newId = await backend.saveArticle(uid, null, article);
      knownArticles.push({ id: newId, ...article });
      report.articlesAdded += 1;
      if (fileId) idMap.set(fileId, newId);
      if (linkedIdsInFile.length > 0) articlesWithLinks.push({ newId, article, linkedIdsInFile });
    } catch (error) {
      recordFailure(error);
    }
  }

  // Second pass: translate the links. A link to an article that isn't in the
  // file (or failed to import) is dropped.
  for (const { newId, article, linkedIdsInFile } of articlesWithLinks) {
    const translated = cleanRelatedIds(linkedIdsInFile.map((fileId) => idMap.get(fileId)).filter((id) => id && id !== newId));
    if (translated.length === 0) continue;
    try {
      await backend.saveArticle(uid, newId, { ...article, relatedIds: translated });
    } catch (error) {
      recordFailure(error);
    }
  }

  // Theme notes. The id is rebuilt from the tag; ids in the file are never trusted.
  const existingNotes = Object.fromEntries(existing.themes.map((theme) => [theme.id, theme.notes]));
  for (const rawTheme of backup.themes) {
    if (!isPlainObject(rawTheme)) continue;
    const tag = cleanText(rawTheme.tag);
    const notes = typeof rawTheme.notes === "string" ? rawTheme.notes.slice(0, MAX_TEXT_LENGTH) : "";
    if (notes.trim() === "") continue;

    const themeId = themeIdForTag(tag);
    if (!isEmptyValue(existingNotes[themeId])) {
      report.themesSkipped += 1;
      continue;
    }
    try {
      await backend.saveTheme(uid, themeId, { tag, notes, updatedAt: Date.now() });
      existingNotes[themeId] = notes;
      report.themesAdded += 1;
    } catch (error) {
      recordFailure(error);
    }
  }

  // Search log. A search with the same day, source and terms is skipped.
  const knownSearchKeys = new Set(existing.searchLog.map(searchEntryKey));
  for (const rawEntry of backup.searchLog) {
    const entry = cleanSearchEntry(rawEntry);
    if (!entry) continue;
    const key = searchEntryKey(entry);
    if (knownSearchKeys.has(key)) {
      report.searchEntriesSkipped += 1;
      continue;
    }
    try {
      await backend.saveSearchLogEntry(uid, null, entry);
      knownSearchKeys.add(key);
      report.searchEntriesAdded += 1;
    } catch (error) {
      recordFailure(error);
    }
  }

  // Criteria. Only used if you have written none yet.
  const incomingCriteria = cleanCriteria(backup.criteria);
  if (incomingCriteria) {
    const alreadyHasCriteria = existing.criteria && (!isEmptyValue(existing.criteria.inclusion) || !isEmptyValue(existing.criteria.exclusion));
    if (alreadyHasCriteria) {
      report.criteriaSkipped = true;
    } else {
      try {
        await backend.saveCriteria(uid, { ...incomingCriteria, updatedAt: Date.now() });
        report.criteriaImported = true;
      } catch (error) {
        recordFailure(error);
      }
    }
  }

  return report;
}

// The lines shown to the person once an import has finished.
export function describeImportReport(report) {
  const lines = [
    `Articles added: ${report.articlesAdded}`,
    `Articles skipped as duplicates: ${report.articlesSkippedDuplicate}`,
  ];
  if (report.articlesInvalid > 0) lines.push(`Articles skipped because they had no title or were unreadable: ${report.articlesInvalid}`);
  lines.push(`Theme notes added: ${report.themesAdded}`);
  if (report.themesSkipped > 0) lines.push(`Theme notes skipped because you already have notes for that theme: ${report.themesSkipped}`);
  lines.push(`Searches added to the search log: ${report.searchEntriesAdded}`);
  if (report.searchEntriesSkipped > 0) lines.push(`Searches skipped because they are already in your log: ${report.searchEntriesSkipped}`);
  if (report.criteriaImported) lines.push("Inclusion and exclusion criteria: added");
  if (report.criteriaSkipped) lines.push("Inclusion and exclusion criteria: skipped, because you already have criteria written");
  if (report.failed > 0) lines.push(`Items that couldn't be saved: ${report.failed} (${report.firstError})`);
  return lines;
}
