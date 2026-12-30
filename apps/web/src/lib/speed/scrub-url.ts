// Speed Insights gets the page path only: no query, no hash and no invite token.
export function scrubUrl(url: string): string {
  return url.replace(/[?#].*$/, "").replace(/\/invite\/[^/]+/, "/invite/[token]");
}
