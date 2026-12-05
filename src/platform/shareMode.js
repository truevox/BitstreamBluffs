/**
 * Share mode for the current build. The web build ('url') shares clickable links whose payload lives in the URL
 * fragment. The itch.io build ('code') runs in a cross-site iframe where the game's own address is useless to a
 * recipient (and itch cannot forward a hash/query into the iframe), so it shares copyable TEXT with a paste code.
 * Defines are injected by Vite; they are undefined in Jest and in unbundled dev, which means 'url' mode.
 */
export function shareMode() {
  try { if (typeof __BB_SHARE_MODE__ !== 'undefined' && __BB_SHARE_MODE__ === 'code') return 'code'; } catch { /* undefined define */ }
  return 'url';
}

/** The public itch.io page (set at build time with BB_ITCH_PAGE_URL), or '' when unknown. */
export function itchPageUrl() {
  try { if (typeof __BB_ITCH_PAGE_URL__ === 'string') return __BB_ITCH_PAGE_URL__; } catch { /* undefined define */ }
  return '';
}

export const GHOST_PASTE_PATH = 'MORE → ENTER SEED → OPEN GHOST LINK';
export const POSTCARD_PASTE_PATH = 'MORE → POSTCARD';

/**
 * Text copied in code mode. `code` is exactly what the in-game paste box accepts and sits alone on the last line.
 * @param {'ghost'|'postcard'} kind
 */
export function shareText(kind, code, page = itchPageUrl()) {
  const headline = kind === 'postcard' ? 'Try my postcard challenge in Bitstream Bluffs!' : 'Ride my ghost in Bitstream Bluffs!';
  const where = kind === 'postcard' ? POSTCARD_PASTE_PATH : GHOST_PASTE_PATH;
  return `${headline}${page ? ' ' + page : ''}\nIn the game: ${where}, then paste:\n${code}`;
}

/**
 * A recipient often pastes the WHOLE copied share message, not just its last line. When the pasted text spans
 * several lines and carries `marker` (e.g. 'bbghost=' or 'BBPC1.'), return everything from the LAST marker on (a
 * wrapped code keeps its continuation lines; callers already strip whitespace); otherwise return the text
 * unchanged, so single-line codes and web links behave exactly as before.
 */
export function extractPastedCode(text, marker) {
  const raw = String(text ?? '');
  if (!/[\r\n]/.test(raw)) return raw;
  const at = raw.lastIndexOf(marker);
  return at >= 0 ? raw.slice(at) : raw;
}
