import type { Components } from "react-markdown";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

/** GitHub's heading anchor: lower case, punctuation dropped, each space a hyphen. */
export function githubHeadingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} _-]/gu, "")
    .replace(/ /g, "-");
}

function textOf(node: HastNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(textOf).join("");
}

/**
 * Gives every heading the id GitHub gives it, so a README table of contents
 * (`[Installation](#installation)`) jumps within the page. Repeated headings
 * get `-1`, `-2`… as on GitHub.
 */
function rehypeHeadingIds() {
  return (tree: HastNode) => {
    const used = new Map<string, number>();
    const walk = (node: HastNode) => {
      if (node.type === "element" && /^h[1-6]$/.test(node.tagName ?? "")) {
        const base = githubHeadingSlug(textOf(node));
        if (base) {
          const seen = used.get(base) ?? 0;
          used.set(base, seen + 1);
          node.properties = { ...node.properties, id: seen ? `${base}-${seen}` : base };
        }
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

/** react-markdown passes its hast `node`; it must not reach the DOM. */
function omitNode<P extends { node?: unknown }>(props: P): Omit<P, "node"> {
  const rest = { ...props };
  delete rest.node;
  return rest;
}

const components: Components = {
  h1: (props) => (
    <h2 className="mt-6 mb-3 text-2xl font-semibold text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h2: (props) => (
    <h3 className="mt-6 mb-3 text-xl font-semibold text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h3: (props) => (
    <h4 className="mt-5 mb-2 text-lg font-semibold text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h4: (props) => (
    <h5 className="mt-4 mb-2 text-base font-semibold text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h5: (props) => (
    <h6 className="mt-4 mb-2 text-sm font-semibold text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h6: (props) => (
    <h6 className="mt-4 mb-2 text-sm font-semibold text-muted-foreground first:mt-0" {...omitNode(props)} />
  ),
  p: (props) => <p className="my-3 leading-relaxed" {...omitNode(props)} />,
  a: ({ href, ...props }) =>
    href?.startsWith("#") ?
      <a
        href={href}
        className="font-medium text-primary underline-offset-2 hover:underline"
        {...omitNode(props)}
      />
    : <a
        href={href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="font-medium text-primary underline-offset-2 hover:underline"
        {...omitNode(props)}
      />,
  ul: (props) => <ul className="my-3 list-disc pl-6" {...omitNode(props)} />,
  ol: (props) => <ol className="my-3 list-decimal pl-6" {...omitNode(props)} />,
  li: (props) => <li className="my-1" {...omitNode(props)} />,
  blockquote: (props) => (
    <blockquote className="my-3 border-l-2 border-border pl-4 text-muted-foreground" {...omitNode(props)} />
  ),
  code: ({ className, ...props }) => (
    <code
      className={
        className ?? "rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] text-foreground"
      }
      {...omitNode(props)}
    />
  ),
  pre: (props) => (
    <pre
      className="my-3 overflow-x-auto rounded-md bg-muted p-4 font-mono text-sm leading-relaxed"
      {...omitNode(props)}
    />
  ),
  hr: (props) => <hr className="my-6 border-border" {...omitNode(props)} />,
  table: (props) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...omitNode(props)} />
    </div>
  ),
  th: (props) => (
    <th className="border border-border px-3 py-1.5 text-left font-semibold" {...omitNode(props)} />
  ),
  td: (props) => <td className="border border-border px-3 py-1.5" {...omitNode(props)} />,
  img: ({ src, alt, ...props }) =>
    typeof src === "string" && src.startsWith("https://") ?
      // eslint-disable-next-line @next/next/no-img-element -- remote README images, unknown hosts
      <img
        src={src}
        alt={alt ?? ""}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="my-3 inline-block max-w-full"
        {...omitNode(props)}
      />
    : null,
};

/**
 * README-like text of a project (Docs/product/projects.md, Rendering rules).
 * Raw HTML is left out (`skipHtml`): READMEs often open with an HTML logo
 * block, which would otherwise show as escaped tags. Unsafe URL schemes are
 * dropped by `defaultUrlTransform`; images load over https only; links to
 * `#anchors` stay in the page and land on GitHub-style heading ids.
 */
export function ProjectMarkdown({ source }: { source: string }) {
  return (
    <div className="text-base break-words text-foreground" data-testid="project-markdown">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHeadingIds]}
        components={components}
        urlTransform={defaultUrlTransform}
      >
        {source}
      </Markdown>
    </div>
  );
}
