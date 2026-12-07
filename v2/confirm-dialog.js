// confirm-dialog.js
//
// A small question box built on the <dialog id="confirm-dialog"> in index.html.
// It is used where the browser's own confirm() would be too plain:
//   - asking before the DOI import overwrites fields that already have text
//   - the duplicate-article warning
//   - the summary shown after importing a backup
//
// askConfirm() returns a promise: true if the person pressed the confirm button,
// false if they pressed cancel or Escape. Pass cancelLabel: null for a message
// with a single OK button.
//
// It can open on top of the add/edit dialog: a second modal <dialog> stacks above the first.

import { createElement } from "./helpers.js";

export function askConfirm({ title, message, details = [], confirmLabel = "OK", cancelLabel = "Cancel" }) {
  const dialog = document.getElementById("confirm-dialog");
  const titleElement = document.getElementById("confirm-title");
  const messageElement = document.getElementById("confirm-message");
  const detailList = document.getElementById("confirm-details");
  const confirmButton = document.getElementById("confirm-ok-button");
  const cancelButton = document.getElementById("confirm-cancel-button");

  // Everything is set with textContent, so article titles can't inject HTML.
  titleElement.textContent = title;
  messageElement.textContent = message || "";
  messageElement.hidden = !message;
  detailList.replaceChildren();
  details.forEach((line) => detailList.appendChild(createElement("li", null, line)));
  detailList.hidden = details.length === 0;
  confirmButton.textContent = confirmLabel;
  cancelButton.textContent = cancelLabel || "Cancel";
  cancelButton.hidden = !cancelLabel;

  return new Promise((resolve) => {
    // The buttons are in a <form method="dialog">, so closing sets returnValue to
    // the pressed button's value. Escape leaves it empty, which counts as "cancel".
    dialog.returnValue = "";
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    dialog.showModal();
    confirmButton.focus();
  });
}
