import type { ReactNode } from "react";

import { typeset } from "../lib/typeset";
import { cn } from "../lib/utils";
import { PostCardCodeBlock } from "./post-card";

const FENCE = /```([\w+#-]*)[^\S\n]*\n([\s\S]*?)\n?```/g;

/** Text with its `code` set apart. Nothing else is interpreted. */
function withInlineCode(text: string): ReactNode[] {
  return text.split(/`([^`\n]+)`/g).map((part, index) =>
    index % 2 === 1 ? (
      <code key={index} className="inline-code font-mono">
        {part}
      </code>
    ) : (
      typeset(part)
    ),
  );
}

/**
 * What a member wrote: line breaks kept, `code` and fenced blocks drawn as in
 * the discussion of the landing. It is not a Markdown renderer.
 */
export function MemberText({
  text,
  copyLabel,
  className,
}: {
  text: string;
  /** Label of the copy button of a code block. */
  copyLabel?: string;
  className?: string;
}) {
  const parts: ReactNode[] = [];
  let from = 0;
  const pushText = (value: string) => {
    const trimmed = value.trim();
    if (trimmed) {
      parts.push(
        <p key={parts.length} className="m-0 max-w-[36rem] text-pretty whitespace-pre-wrap">
          {withInlineCode(trimmed)}
        </p>,
      );
    }
  };

  for (const match of text.matchAll(FENCE)) {
    pushText(text.slice(from, match.index));
    parts.push(
      <PostCardCodeBlock
        key={parts.length}
        language={match[1] || "code"}
        snippet={match[2] ?? ""}
        copyLabel={copyLabel}
      />,
    );
    from = match.index + match[0].length;
  }
  pushText(text.slice(from));

  return (
    <div className={cn("flex flex-col gap-3.5 leading-[1.65] text-copy", className)}>{parts}</div>
  );
}
