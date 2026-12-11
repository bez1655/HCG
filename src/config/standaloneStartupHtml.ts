const BROWSER_ONLY_HEAD =
  /[ \t]*<!-- HCG browser-only startup head -->[\s\S]*?<!-- \/HCG browser-only startup head -->\r?\n?/g;

/**
 * The standalone Android WebView does not use Telegram Mini App sign-in.
 * Keep optional remote resources out of its startup path so that it can
 * render the local login form before any network service is reachable.
 */
export function standaloneStartupHtml(html: string, mode: string): string {
  return mode === "standalone" ? html.replace(BROWSER_ONLY_HEAD, "") : html;
}

// Orbitron/Tektur and other decorative browser faces are optional on Android.
// In CSS an early external @import still blocks style application, even after
// the redundant font stylesheet link is removed from standalone HTML.
const REMOTE_CSS_IMPORT =
  /^@import\s+(?:url\(\s*)?["'](?:https?:)?\/\/[^"'\r\n]+["']\s*\)?[^;\r\n]*;\r?\n?/gm;

export function standaloneStartupCss(css: string, mode: string): string {
  return mode === "standalone" ? css.replace(REMOTE_CSS_IMPORT, "") : css;
}
