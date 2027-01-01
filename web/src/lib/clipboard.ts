/**
 * Puts text on the clipboard and says whether it got there. A browser may have
 * no clipboard (a page not served over HTTPS, some in-app browsers) or refuse
 * the write; the button that asked has to say so instead of doing nothing.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
