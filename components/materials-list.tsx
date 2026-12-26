import { KindBadge } from "@/components/kind-badge";
import { OutlineLink } from "@/components/outline-link";
import { textDirection } from "@/lib/direction";
import { viewerKind } from "@/lib/files";
import { AR } from "@/lib/strings.ar";

export type StudentMaterial = {
  id: string;
  title: string;
  url: string | null;
  file_name: string | null;
  mime_type: string | null;
};

export function MaterialsList({ materials }: { materials: StudentMaterial[] }) {
  if (materials.length === 0) {
    return <p className="text-muted-foreground">{AR.live.noMaterials}</p>;
  }
  return (
    <ul className="divide-y border-y">
      {materials.map((material) => (
        <li
          key={material.id}
          data-testid="material-row"
          className="flex flex-wrap items-center justify-between gap-2 py-3"
        >
          <span className="flex min-w-0 items-center gap-3">
            <KindBadge fileName={material.url !== null ? null : material.file_name} />
            <span dir={textDirection(material.title)} className="text-right min-w-0 font-medium [overflow-wrap:anywhere]">
              {material.title}
            </span>
          </span>
          <span className="flex flex-wrap gap-2">
            {material.url !== null ? (
              <OutlineLink href={material.url} target="_blank" rel="noopener noreferrer">
                {AR.materials.openLink}
              </OutlineLink>
            ) : (
              <>
                {/* A new tab, so a half-written answer and chosen files stay here. */}
                {viewerKind(material.file_name, material.mime_type) && (
                  <OutlineLink href={`/view/${material.id}`} target="_blank" rel="noopener">
                    {AR.materials.view}
                  </OutlineLink>
                )}
                <OutlineLink href={`/files/material/${material.id}`}>
                  {AR.materials.download}
                </OutlineLink>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
