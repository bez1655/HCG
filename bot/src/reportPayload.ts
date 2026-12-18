/** Preserve all source characters and Telegram formatting across shared pages. */
export function splitReport(text: string, html = false): string[] {
  const max = 3500;
  const pages: string[] = [];
  let page = "";
  const tags: string[] = [];
  const close = () =>
    tags
      .slice()
      .reverse()
      .map((tag) => `</${tag}>`)
      .join("");
  const tokens = html
    ? (text.match(/<\/?(?:b|i|code)>|&(?:amp|lt|gt|quot|#39);|[^]/gu) ?? [])
    : text;
  for (const token of tokens) {
    if (page.length + token.length + close().length + 8 > max) {
      pages.push(page + close());
      page = tags.map((tag) => `<${tag}>`).join("");
    }
    page += token;
    const tag = html ? token.match(/^<(\/?)(b|i|code)>$/) : null;
    if (tag) {
      if (tag[1]) tags.pop();
      else tags.push(tag[2]);
    }
  }
  if (page) pages.push(page);
  return pages;
}
