export function isIncognitoWindow(): boolean {
  return new URLSearchParams(window.location.search).get('incognito') === '1';
}
