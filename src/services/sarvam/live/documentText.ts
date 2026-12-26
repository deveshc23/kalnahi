/** Document AI answers with blocks of text on pages. Tables come as HTML. */
export interface DocAiResults {
  documents?: Array<{ pages?: Array<{ blocks?: Array<{ text?: string; reading_order?: number }> }> }>;
}

/** The whole document as plain text: page by page, in reading order, with each table row on its own line. */
export function documentText(results: DocAiResults): string {
  return (results.documents ?? [])
    .flatMap((document) => document.pages ?? [])
    .flatMap((page) => [...(page.blocks ?? [])].sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0)))
    .map((block) => withoutTableTags(block.text ?? ""))
    .filter(Boolean)
    .join("\n\n");
}

function withoutTableTags(text: string): string {
  if (!/<table/i.test(text)) return text.trim();
  return text
    .replace(/\s*\n\s*/g, " ")
    .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, " | ")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .split("\n")
    .map((row) => row.trim())
    .filter(Boolean)
    .join("\n");
}
