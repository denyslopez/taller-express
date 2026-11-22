import { Fragment, type ReactNode } from "react";

/**
 * Render seguro de texto enriquecido para las respuestas de CARVIS.
 *
 * Soporta negritas (**texto** / __texto__), cursivas (*texto*), código en línea (`texto`),
 * viñetas (-, *, •), listas numeradas y párrafos. No interpreta HTML: todo se construye como
 * nodos de React, así que cualquier etiqueta que llegue en el texto se muestra literal.
 */

const INLINE_PATTERN = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\n]+\*)/g;

const renderInline = (text: string, keyPrefix: string): ReactNode[] => {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(INLINE_PATTERN.source, "g");

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${match.index}`;

    if (token.startsWith("**") || token.startsWith("__")) {
      nodes.push(
        <strong key={key} className="font-semibold text-te-text">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-te-glass-bg px-1 py-0.5 font-mono text-[12.5px] text-te-text"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
};

type Block =
  | { type: "paragraph"; lines: string[] }
  | { type: "bullet"; items: string[] }
  | { type: "ordered"; items: string[] };

const BULLET_RE = /^\s*[-*•]\s+(.*)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.*)$/;

const toBlocks = (text: string): Block[] => {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let current: Block | null = null;

  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };

  for (const line of lines) {
    if (line.trim() === "") {
      flush();
      continue;
    }

    const bullet = BULLET_RE.exec(line);
    const ordered = ORDERED_RE.exec(line);

    if (bullet) {
      if (current?.type !== "bullet") {
        flush();
        current = { type: "bullet", items: [] };
      }
      current.items.push(bullet[1] ?? "");
      continue;
    }

    if (ordered) {
      if (current?.type !== "ordered") {
        flush();
        current = { type: "ordered", items: [] };
      }
      current.items.push(ordered[1] ?? "");
      continue;
    }

    if (current?.type !== "paragraph") {
      flush();
      current = { type: "paragraph", lines: [] };
    }
    current.lines.push(line.trim());
  }

  flush();
  return blocks;
};

export default function RichText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const blocks = toBlocks(text);

  return (
    <div className={`space-y-2 break-words ${className}`}>
      {blocks.map((block, index) => {
        const key = `block-${index}`;

        if (block.type === "bullet") {
          return (
            <ul key={key} className="list-disc space-y-1 pl-4 marker:text-te-orange">
              {block.items.map((item, itemIndex) => (
                <li key={`${key}-${itemIndex}`}>
                  {renderInline(item, `${key}-${itemIndex}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ordered") {
          return (
            <ol key={key} className="list-decimal space-y-1 pl-4 marker:text-te-orange">
              {block.items.map((item, itemIndex) => (
                <li key={`${key}-${itemIndex}`}>
                  {renderInline(item, `${key}-${itemIndex}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={key}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={`${key}-${lineIndex}`}>
                {lineIndex > 0 && <br />}
                {renderInline(line, `${key}-${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
