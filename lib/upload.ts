import { createClient } from "@/lib/supabase/client";

/** Uploads straight to Storage as the signed-in user, reporting progress. */
export async function uploadWithProgress(
  bucket: "materials" | "submissions",
  path: string,
  file: Blob,
  mimeType: string,
  onProgress: (percent: number) => void
): Promise<boolean> {
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return false;

  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open(
      "POST",
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${path}`
    );
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    request.setRequestHeader("Content-Type", mimeType);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => resolve(request.status >= 200 && request.status < 300);
    request.onerror = () => resolve(false);
    request.send(file);
  });
}
