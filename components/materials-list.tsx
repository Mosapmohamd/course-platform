import { buttonVariants } from "@/components/ui/button";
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

const action = buttonVariants({ variant: "outline", size: "sm" });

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
              <a href={material.url} target="_blank" rel="noopener noreferrer" className={action}>
                {AR.materials.openLink}
              </a>
            ) : (
              <>
                {/* A new tab, so a half-written answer and chosen files stay here. */}
                {viewerKind(material.file_name, material.mime_type) && (
                  <a href={`/view/${material.id}`} target="_blank" rel="noopener" className={action}>
                    {AR.materials.view}
                  </a>
                )}
                <a href={`/files/material/${material.id}`} className={action}>
                  {AR.materials.download}
                </a>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
