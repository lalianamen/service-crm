import "server-only";
import { AwsV4Signer } from "aws4fetch";
import { env } from "./env";

/** A link to one object of the private storage for a short time. The keys of the storage never leave the server. */
export async function signedUrl(method: "GET" | "HEAD" | "PUT", key: string, seconds: number, options: { headers?: Record<string, string>; name?: string } = {}) {
  const storage = env.files;
  if (!storage) throw new Error("The file storage is not set up");
  const { url: base, ...keys } = storage;
  const url = new URL(`${base}/${key}`);
  url.searchParams.set("X-Amz-Expires", String(seconds));
  if (options.name) url.searchParams.set("response-content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(options.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`);
  // allHeaders: the type and the size are part of the signature, so the link takes nothing else
  const signer = new AwsV4Signer({ method, url: url.toString(), headers: options.headers, service: "s3", signQuery: true, allHeaders: true, ...keys });
  return (await signer.sign()).url.toString();
}

/** The size of a stored object, or null when it is not there. */
export async function storedSize(key: string) {
  const response = await fetch(await signedUrl("HEAD", key, 60), { method: "HEAD", cache: "no-store" });
  return response.ok ? Number(response.headers.get("content-length")) : null;
}
