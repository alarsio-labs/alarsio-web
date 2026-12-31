/** Ctrl+K (Cmd+K on a Mac) follows the Search link. A ref callback, so it lasts as long as the link. */
export function searchShortcut(link: HTMLAnchorElement | null) {
  if (!link) return;
  const onKey = (e: KeyboardEvent) => {
    // e.key is missing on the keydown a browser sends while it autofills.
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key?.toLowerCase() !== "k") return;
    e.preventDefault();
    link.click();
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
