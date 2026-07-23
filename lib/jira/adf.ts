export type AdfTextNode = { type: "text"; text: string };
export type AdfParagraphNode = { type: "paragraph"; content?: AdfTextNode[] };
export type AdfBulletListNode = {
  type: "bulletList";
  content: Array<{ type: "listItem"; content: AdfParagraphNode[] }>;
};
export type AdfDocument = {
  version: 1;
  type: "doc";
  content: Array<AdfParagraphNode | AdfBulletListNode>;
};

export function textToAdf(value: string): AdfDocument {
  const content: AdfDocument["content"] = [];
  let list: AdfBulletListNode | null = null;
  const flushList = () => {
    if (list) content.push(list);
    list = null;
  };

  for (const rawLine of value.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    if (bullet?.[1]) {
      list ??= { type: "bulletList", content: [] };
      list.content.push({
        type: "listItem",
        content: [
          { type: "paragraph", content: [{ type: "text", text: bullet[1] }] },
        ],
      });
      continue;
    }
    flushList();
    content.push(
      line
        ? { type: "paragraph", content: [{ type: "text", text: line }] }
        : { type: "paragraph" },
    );
  }
  flushList();
  return {
    version: 1,
    type: "doc",
    content: content.length ? content : [{ type: "paragraph" }],
  };
}
