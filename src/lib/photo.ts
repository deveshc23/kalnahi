/** Smaller photos are sent as they are. */
const LARGE = 1.5 * 1024 * 1024;
/** About 200 dots per inch on an A4 page. Counting pixels, not the longest side, keeps long receipts readable. */
const PIXELS = 4_500_000;

/** Phone photos are often larger than one request may be. This makes a smaller JPEG that Document AI can still read. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= LARGE) return file;
  try {
    const photo = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, Math.sqrt(PIXELS / (photo.width * photo.height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(photo.width * scale);
    canvas.height = Math.round(photo.height * scale);
    const paper = canvas.getContext("2d");
    if (!paper) return file;
    // JPEG has no transparency, and a see-through PNG would turn black.
    paper.fillStyle = "white";
    paper.fillRect(0, 0, canvas.width, canvas.height);
    paper.drawImage(photo, 0, 0, canvas.width, canvas.height);
    photo.close();
    const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!smaller || smaller.size >= file.size) return file;
    return new File([smaller], `${file.name.replace(/\.\w+$/, "")}.jpg`, { type: "image/jpeg" });
  } catch {
    // The browser can't open it, so KalNahi sends the original.
    return file;
  }
}
