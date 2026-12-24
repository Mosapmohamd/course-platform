import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const WEB_URL = /^https?:\/\//i;

// Raw HTML is never enabled, so tags in the source are shown as text.
const components: Components = {
  p: ({ children }) => <p dir="auto">{children}</p>,
  h1: ({ children }) => <h4 dir="auto" className="text-base font-semibold">{children}</h4>,
  h2: ({ children }) => <h4 dir="auto" className="text-base font-semibold">{children}</h4>,
  h3: ({ children }) => <h4 dir="auto" className="font-semibold">{children}</h4>,
  ul: ({ children }) => <ul className="list-inside list-disc space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-inside list-decimal space-y-1">{children}</ol>,
  li: ({ children }) => <li dir="auto">{children}</li>,
  a: ({ href, children }) =>
    href && WEB_URL.test(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  pre: ({ children }) => (
    <pre dir="ltr" className="max-w-full overflow-x-auto rounded-md bg-muted p-3 text-left text-xs whitespace-pre">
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
  th: ({ children }) => <th dir="auto" className="border px-2 py-1 font-semibold">{children}</th>,
  td: ({ children }) => <td dir="auto" className="border px-2 py-1">{children}</td>,
  img: ({ src, alt }) =>
    typeof src === "string" && WEB_URL.test(src) ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt ?? ""} className="h-auto max-w-full" />
    ) : null,
};

export function Markdown({ source }: { source: string }) {
  return (
    <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={(url) => (WEB_URL.test(url) ? url : "")}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
