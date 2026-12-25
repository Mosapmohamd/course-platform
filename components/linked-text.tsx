import { textDirection } from "@/lib/direction";
import { splitLinks } from "@/lib/linkify";

/** A student's text: plain, with web addresses as links. Never HTML or Markdown. */
export function LinkedText({ text }: { text: string }) {
  return (
    <div className="min-w-0 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
      {text.split(/\r?\n/).map((line, number) => (
        <p key={number} data-testid="answer-line" dir={textDirection(line)} className="min-h-[1lh]">
          {splitLinks(line).map((part, index) =>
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
      ))}
    </div>
  );
}
