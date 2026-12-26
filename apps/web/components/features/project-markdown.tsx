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
    <h2 className="mt-8 mb-3 text-[1.5rem] leading-tight font-[600] tracking-[-0.03em] text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h2: (props) => (
    <h3 className="text-heading mt-8 mb-2.5 text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h3: (props) => (
    <h4 className="text-subheading mt-6 mb-2 text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h4: (props) => (
    <h5 className="mt-4 mb-2 text-base font-[620] text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h5: (props) => (
    <h6 className="mt-4 mb-2 text-sm font-[620] text-foreground first:mt-0" {...omitNode(props)} />
  ),
  h6: (props) => (
    <h6 className="mt-4 mb-2 text-sm font-[620] text-muted-foreground first:mt-0" {...omitNode(props)} />
  ),
  p: (props) => <p className="my-3 leading-[1.7]" {...omitNode(props)} />,
  a: ({ href, ...props }) =>
    href?.startsWith("#") ?
      <a
        href={href}
        className="link"
        {...omitNode(props)}
      />
    : <a
        href={href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="link"
        {...omitNode(props)}
      />,
  ul: (props) => <ul className="my-3 list-disc pl-6 marker:text-arrival-soft" {...omitNode(props)} />,
  ol: (props) => <ol className="my-3 list-decimal pl-6 marker:text-arrival-soft" {...omitNode(props)} />,
  li: (props) => <li className="my-1" {...omitNode(props)} />,
  blockquote: (props) => (
    <blockquote className="mx-0 my-4 rounded-md bg-background px-4 py-1 text-copy" {...omitNode(props)} />
  ),
  code: ({ className, ...props }) => (
    <code
      className={
        className ?? "rounded-sm bg-background px-1.5 py-0.5 font-mono text-[0.88em] text-primary"
      }
      {...omitNode(props)}
    />
  ),
  pre: (props) => (
    <div className="code-well my-4">
      <pre
        className="m-0 overflow-x-auto px-4 py-3.5 font-mono text-[0.84rem] leading-relaxed"
        {...omitNode(props)}
      />
    </div>
  ),
  hr: (props) => <hr className="my-6 border-border" {...omitNode(props)} />,
  table: (props) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...omitNode(props)} />
    </div>
  ),
  th: (props) => (
    <th className="border-b border-border py-2 pr-6 text-left font-[600] text-foreground" {...omitNode(props)} />
  ),
  td: (props) => <td className="border-b border-border py-2 pr-6" {...omitNode(props)} />,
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
    <div className="text-base break-words text-copy" data-testid="project-markdown">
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
