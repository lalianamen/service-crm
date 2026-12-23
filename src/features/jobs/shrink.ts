import { MAX_PHOTO } from "@/schemas/assistant";
import { MAX_FILE, MAX_PREVIEW, typeOf } from "@/schemas/file";

async function draw(picture: ImageBitmap, side: number, quality: number) {
  const scale = Math.min(1, side / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // a transparent picture would become black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
}

/**
 * A photo becomes small enough for the free storage and slow internet, and loses the hidden place and time
 * the phone writes into it. A picture this browser cannot read, and any other file, goes as it is.
 */
export async function prepare(file: File) {
  const type = typeOf(file.name) ?? (file.type === "image/jpeg" ? file.type : undefined);
  if (type?.startsWith("image/")) {
    const picture = await createImageBitmap(file).catch(() => null);
    if (picture) {
      const [full, preview] = [await draw(picture, 2000, 0.8), await draw(picture, 480, 0.7)];
      picture.close();
      if (full && preview && preview.size <= MAX_PREVIEW)
        return { body: full, preview, type: "image/jpeg", name: file.name.replace(/\.[^.]*$/, "") + ".jpg" };
    }
  }
  if (!type || file.size > MAX_FILE || !file.size) return null;
  return { body: file as Blob, preview: null, type, name: file.name };
}

/** A photo for the assistant: a data address of a JPEG, large enough to read a label. null: this browser cannot read the file. */
export async function photoToRead(file: File) {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return null;
  try {
    for (const [side, quality] of [[1568, 0.8], [1568, 0.6], [1200, 0.5]]) {
      const blob = await draw(picture, side, quality);
      const url = blob && await new Promise<string>((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result));
        reader.onerror = fail;
        reader.readAsDataURL(blob);
      });
      if (url && url.length <= MAX_PHOTO) return url;
    }
    return null;
  } finally {
    picture.close();
  }
}
