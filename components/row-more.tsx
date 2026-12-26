import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AR } from "@/lib/strings.ar";

/** A row's one extra button: dots on a phone, the word from 640 px up. */
export function MoreButton({
  open,
  onToggle,
  title,
  panelId,
}: {
  open: boolean;
  onToggle: () => void;
  /** The row's title, so each button has its own name. */
  title: string;
  panelId: string;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      aria-expanded={open}
      aria-controls={panelId}
      aria-label={`${AR.spine.more}: ${title}`}
      onClick={onToggle}
      className="min-w-11 px-0 sm:px-3"
    >
      <MoreHorizontal aria-hidden="true" className="sm:hidden" />
      <span className="hidden sm:inline">{AR.spine.more}</span>
    </Button>
  );
}

/** What the button opens. Closed, it stays mounted and nothing in it can be reached. */
export function MorePanel({ id, open, children }: { id: string; open: boolean; children: React.ReactNode }) {
  return (
    <div id={id} className="fold" data-open={open || undefined} inert={!open}>
      <div>
        {/* The padding keeps focus outlines from being cut by the fold. */}
        <div className="space-y-2 px-1.5 pt-2 pb-1.5">{children}</div>
      </div>
    </div>
  );
}
