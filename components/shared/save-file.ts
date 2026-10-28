// Some browsers cancel a download whose object URL is revoked in the same task as the click.
const REVOKE_AFTER_MS = 1_000;

/** Saves `text` as a file from the browser: one hidden link click on an object URL (client-side exports, PD-37). */
export function saveTextFile(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
