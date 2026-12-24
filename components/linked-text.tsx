import { splitLinks } from "@/lib/linkify";

/** A student's text: plain, with web addresses as links. Never HTML or Markdown. */
export function LinkedText({ text }: { text: string }) {
  return (
    <p dir="auto" className="min-w-0 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
      {splitLinks(text).map((part, index) =>
        part.href ? (
          <a
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="text-primary underline"
          >
            {part.text}
          </a>
        ) : (
          part.text
        )
      )}
    </p>
  );
}
