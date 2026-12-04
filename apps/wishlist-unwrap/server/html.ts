const escaped = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as const;
const entities = new Map(Object.entries({ amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"' }));

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => escaped[character as keyof typeof escaped]);
}

export function decodeHtml(value: string): string {
  // shortcut: common named entities and numeric entities only, use an HTML parser if previews need full entity or charset support.
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original: string, entity: string) => {
    if (!entity.startsWith("#")) return entities.get(entity.toLowerCase()) ?? original;
    const point = /^#x/i.test(entity) ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "\ufffd";
  });
}
