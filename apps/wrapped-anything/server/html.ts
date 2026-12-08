const escaped = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as const;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => escaped[character as keyof typeof escaped]);
}
