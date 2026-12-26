/** Shared by the composer and the intake route, so the browser and the server refuse the same files. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_TYPES: readonly string[] = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

export function checkUpload(file: { name: string; type: string; size: number }): string | null {
  if (!DOCUMENT_TYPES.includes(file.type)) {
    return `KalNahi can't read ${file.name}. Add a PDF, PNG, JPG or WEBP file.`;
  }
  if (file.size === 0) {
    return `${file.name} is empty. Try exporting or photographing it again.`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `${file.name} is ${Math.round(file.size / (1024 * 1024))} MB. The limit is 10 MB, so try a smaller scan or a photo.`;
  }
  return null;
}
