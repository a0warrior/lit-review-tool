// helpers.js
//
// Small functions shared by app.js and the other modules.
// In v1 these lived inside app.js. They moved here in v2 so the new modules
// (themes, backup, citation, and so on) can use them without importing app.js.
//
// Nothing here runs at load time, so every function is safe to import anywhere.

// Builds one element. Text always goes in through textContent, never innerHTML,
// so text from the database can never be read as HTML.
export function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function isEmptyValue(value) {
  if (Array.isArray(value)) return value.length === 0;
  return value === undefined || value === null || String(value).trim() === "";
}

// Only allow normal web links, so a saved URL can never run code.
export function isSafeUrl(text) {
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch (error) {
    return false;
  }
}

// "2026-12-07" becomes "December 7, 2026" (without shifting by time zone).
export function formatDate(isoDate) {
  const parts = String(isoDate).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDate);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

// Today's date as "2026-12-07", using the person's own calendar day.
// (toISOString() would use UTC and can show tomorrow's date in the evening.)
export function todayIsoDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// The value of a field on an article, or the field's default when the article
// has nothing there. This is what lets v2 read v1 articles, which were saved
// before fields such as "readingStatus" existed.
export function getFieldValue(article, field) {
  const value = article[field.key];
  if (isEmptyValue(value) && field.defaultValue !== undefined) return field.defaultValue;
  return value;
}

export function showToast(message, isError = false) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("visible"), 3500);
}

export function debounce(callback, delay) {
  let timer;
  return function debounced() {
    clearTimeout(timer);
    timer = setTimeout(callback, delay);
  };
}

// Downloads text as a file. Used by the CSV export and the JSON backup.
export function downloadTextFile(filename, mimeType, text) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Copies text to the clipboard. Returns true if it worked.
// The modern clipboard API needs a secure page (https or localhost) and a
// permission the browser may refuse, so there is an older fallback: put the
// text in a hidden textarea, select it, and run the "copy" command.
export async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      // Fall through to the older method below.
    }
  }

  const helper = createElement("textarea", "offscreen");
  helper.value = text;
  helper.setAttribute("readonly", "");
  helper.setAttribute("aria-hidden", "true");
  // If a dialog is open, everything outside it is inert and cannot be selected,
  // so the helper has to live inside the open dialog.
  const parent = document.querySelector("dialog[open]") || document.body;
  parent.appendChild(helper);
  helper.select();
  helper.setSelectionRange(0, text.length);

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch (error) {
    copied = false;
  }
  helper.remove();
  return copied;
}
