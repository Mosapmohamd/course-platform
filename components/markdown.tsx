import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { proseText, textDirection } from "@/lib/direction";

const WEB_URL = /^https?:\/\//i;

const dirOf = (node: unknown) => textDirection(proseText(node));

// Raw HTML is never enabled, so tags in the source are shown as text.
const components: Components = {
  p: ({ node, children }) => <p dir={dirOf(node)}>{children}</p>,
  h1: ({ node, children }) => (
    <h4 dir={dirOf(node)} className="text-base font-semibold">{children}</h4>
  ),
  h2: ({ node, children }) => (
    <h4 dir={dirOf(node)} className="text-base font-semibold">{children}</h4>
  ),
  h3: ({ node, children }) => (
    <h4 dir={dirOf(node)} className="font-semibold">{children}</h4>
  ),
  h4: ({ node, children }) => (
    <h4 dir={dirOf(node)} className="font-semibold">{children}</h4>
  ),
  h5: ({ node, children }) => (
    <h4 dir={dirOf(node)} className="font-semibold">{children}</h4>
  ),
  h6: ({ node, children }) => (
    <h4 dir={dirOf(node)} className="font-semibold">{children}</h4>
  ),
  ul: ({ children }) => <ul className="list-inside list-disc space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-inside list-decimal space-y-1">{children}</ol>,
  li: ({ node, children }) => <li dir={dirOf(node)}>{children}</li>,
  a: ({ href, children }) =>
    href && WEB_URL.test(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  pre: ({ children }) => (
    <pre dir="ltr" className="max-w-full overflow-x-auto rounded-[10px] bg-muted p-3 text-left text-sm whitespace-pre">
      {children}
    </pre>
  ),
  code: ({ children, className }) => (
    <code dir="ltr" className={`font-mono ${className ?? ""}`}>{children}</code>
  ),
  table: ({ children }) => (
    <div className="max-w-full overflow-x-auto">
      <table className="border-collapse [overflow-wrap:normal]">{children}</table>
    </div>
  ),
  th: ({ node, children }) => <th dir={dirOf(node)} className="border px-2 py-1 font-semibold">{children}</th>,
  td: ({ node, children }) => <td dir={dirOf(node)} className="border px-2 py-1">{children}</td>,
  img: ({ src, alt }) =>
    typeof src === "string" && WEB_URL.test(src) ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt ?? ""} className="h-auto max-w-full" />
    ) : null,
};

// For a student's text: nothing is asked of another site.
const withoutImages: Components = {
  ...components,
  img: ({ alt }) => <span>{alt}</span>,
};

export function Markdown({ source, images = true }: { source: string; images?: boolean }) {
  return (
    <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={images ? components : withoutImages}
        urlTransform={(url) => (WEB_URL.test(url) ? url : "")}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
