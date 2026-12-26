/**
 * Vercel refuses any request over 4.5 MB before KalNahi sees it. This leaves room for the text around the files.
 * Shared by the browser and the routes, so both refuse the same files.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const DOCUMENT_TYPES: readonly string[] = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

/** Rounded up, so a file that is just over the limit doesn't read as 4 MB. */
const megabytes = (bytes: number) => `${Math.ceil((bytes / (1024 * 1024)) * 10) / 10} MB`;

/** Large photos pass: they are made smaller before they are sent. A PDF can't be. */
export function checkUpload(file: { name: string; type: string; size: number }): string | null {
  if (!DOCUMENT_TYPES.includes(file.type)) {
    return `KalNahi can't read ${file.name}. Add a PDF, PNG, JPG or WEBP file.`;
  }
  if (file.size === 0) {
    return `${file.name} is empty. Try exporting or photographing it again.`;
  }
  if (file.type === "application/pdf" && file.size > MAX_UPLOAD_BYTES) {
    return `${file.name} is ${megabytes(file.size)}, and the limit for a PDF is 4 MB. Add a photo of the page that matters instead.`;
  }
  return null;
}

/** The file and the voice note travel in one request, so they share the limit. */
export function checkNoteSize(file: { name: string; size: number } | null, voice: { size: number } | null): string | null {
  if ((file?.size ?? 0) + (voice?.size ?? 0) <= MAX_UPLOAD_BYTES) return null;
  if (file && voice) return "The file and the voice note are too large to send together. Remove one, and add it as its own note.";
  if (file) return `${file.name} is ${megabytes(file.size)}, and the limit is 4 MB. Try a smaller photo.`;
  return "This voice note is too long to send. Record a shorter one, about 3 minutes at most.";
}
