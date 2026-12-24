export const MAX_COURSE_FILE_BYTES = 50 * 1024 * 1024;
export const LARGE_FILE_BYTES = 20 * 1024 * 1024;

const COURSE_FILE_EXTENSIONS = [
  "ipynb", "csv", "md", "html", "htm", "pdf",
  "png", "jpg", "jpeg", "gif", "webp", "svg",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx",
];

export const COURSE_FILE_ACCEPT = COURSE_FILE_EXTENSIONS.map((e) => `.${e}`).join(",");

function extensionOf(fileName: string): string {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(fileName);
  return match ? match[1].toLowerCase() : "";
}

/** A Storage path with an ASCII name. The original name is kept in the database. */
export function storagePath(folder: string, fileName: string): string {
  return `${folder}/${crypto.randomUUID()}.${extensionOf(fileName) || "bin"}`;
}

/** True only for a name made by storagePath directly inside this folder. */
export function isInsideFolder(path: string, folder: string): boolean {
  if (!path.startsWith(`${folder}/`)) return false;
  return /^[0-9a-f-]{36}\.[a-z0-9]{1,10}$/.test(path.slice(folder.length + 1));
}

export function checkCourseFile(file: {
  name: string;
  size: number;
}): "bad_file_type" | "file_too_large" | null {
  if (!COURSE_FILE_EXTENSIONS.includes(extensionOf(file.name))) return "bad_file_type";
  if (file.size > MAX_COURSE_FILE_BYTES) return "file_too_large";
  return null;
}

export function isLargeFile(size: number): boolean {
  return size > LARGE_FILE_BYTES;
}

export function storedMimeType(browserType: string): string {
  return browserType || "application/octet-stream";
}

/** Which viewer opens a file, or null when it can only be downloaded. */
export function viewerKind(
  fileName: string | null,
  mimeType: string | null
): "html" | "pdf" | null {
  const extension = extensionOf(fileName ?? "");
  const unknown = mimeType === "application/octet-stream";
  if ((extension === "html" || extension === "htm") && (unknown || mimeType === "text/html")) {
    return "html";
  }
  if (extension === "pdf" && (unknown || mimeType === "application/pdf")) return "pdf";
  return null;
}

export function isWebUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
