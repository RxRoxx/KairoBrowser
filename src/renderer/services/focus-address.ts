/** Puts the caret in the top address bar after a new tab has rendered. */
export function focusAddressBar() {
  window.setTimeout(() => {
    const field = document.getElementById('kairo-address');
    if (field instanceof HTMLInputElement) field.focus();
  }, 0);
}
