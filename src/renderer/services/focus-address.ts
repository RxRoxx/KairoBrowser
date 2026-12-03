/** Puts the caret in the top address bar after a new tab has rendered. */
export function focusAddressBar() {
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      const field = document.getElementById('kairo-address');
      if (!(field instanceof HTMLInputElement)) return;
      field.dataset.keep = '1';
      field.focus();
    });
  });
}
