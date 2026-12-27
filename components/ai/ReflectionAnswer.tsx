type Block = { type: "heading" | "text"; text: string } | { type: "list"; items: string[] };

/** 回答に出てくる markdown（見出し・箇条書き・段落）だけを読み取る。太字の記号は外す。 */
function parse(markdown: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.replaceAll("**", "").trim();
    if (!line || /^-{3,}$/.test(line)) continue;
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    const item = line.match(/^[-*・]\s*(.+)$/);
    const last = blocks.at(-1);
    if (heading) blocks.push({ type: "heading", text: heading[1] });
    else if (!item) blocks.push({ type: "text", text: line });
    else if (last?.type === "list") last.items.push(item[1]);
    else blocks.push({ type: "list", items: [item[1]] });
  }
  return blocks;
}

/** Claude の回答を読みやすく表示する。 */
export function ReflectionAnswer({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-relaxed text-zinc-200">
      {parse(text).map((block, i) => {
        if (block.type === "heading") {
          return (
            <h2 key={i} className="mt-5 text-sm text-zinc-400 first:mt-0">
              {block.text}
            </h2>
          );
        }
        if (block.type === "list") {
          return (
            <ul key={i} className="flex list-disc flex-col gap-1.5 pl-5">
              {block.items.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          );
        }
        return <p key={i}>{block.text}</p>;
      })}
    </div>
  );
}
