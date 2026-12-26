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
    return <p className="text-sm text-muted-foreground">{AR.live.noMaterials}</p>;
  }
  return (
    <ul className="space-y-2">
      {materials.map((material) => (
        <li
          key={material.id}
          data-testid="material-row"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2"
        >
          <span
            dir={textDirection(material.title)}
            className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]"
          >
            {material.title}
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
