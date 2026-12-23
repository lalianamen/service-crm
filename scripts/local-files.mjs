// A stand-in for the file storage, for development and tests only. Keeps everything in memory.
// Checks signatures the way the real one does, so a wrong link fails here too.
import { createServer } from "node:http";
import { AwsV4Signer } from "aws4fetch";

const PORT = 54332;
const files = new Map();

async function allowed(request, url) {
  const query = url.searchParams;
  const given = query.get("X-Amz-Signature");
  const date = query.get("X-Amz-Date");
  if (!given || !date) return false;
  const made = Date.parse(date.replace(/(....)(..)(..)T(..)(..)(..)Z/, "$1-$2-$3T$4:$5:$6Z"));
  if (Date.now() > made + Number(query.get("X-Amz-Expires")) * 1000) return false;
  const headers = {};
  for (const name of query.get("X-Amz-SignedHeaders").split(";")) if (name !== "host") headers[name] = request.headers[name];
  const clean = new URL(url);
  for (const name of [...query.keys()]) if (/^X-Amz-(Signature|Date|Credential|Algorithm|SignedHeaders)$/.test(name)) clean.searchParams.delete(name);
  const signed = await new AwsV4Signer({
    method: request.method, url: clean, headers, accessKeyId: "local", secretAccessKey: "local",
    service: "s3", region: "us-east-2", datetime: date, signQuery: true, allHeaders: true,
  }).sign();
  return signed.url.searchParams.get("X-Amz-Signature") === given;
}

createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET, PUT, HEAD");
  response.setHeader("Access-Control-Allow-Headers", "*");
  const url = new URL(request.url, `http://${request.headers.host}`);
  if (request.method === "OPTIONS" || url.pathname === "/") return response.end();
  if (!(await allowed(request, url))) return response.writeHead(403).end();
  if (request.method === "PUT") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    files.set(url.pathname, { type: request.headers["content-type"], body: Buffer.concat(chunks) });
    return response.end();
  }
  const file = files.get(url.pathname);
  if (!file) return response.writeHead(404).end();
  const name = url.searchParams.get("response-content-disposition");
  response.writeHead(200, { "Content-Type": file.type, "Content-Length": file.body.length, ...(name && { "Content-Disposition": name }) });
  response.end(request.method === "HEAD" ? undefined : file.body);
}).listen(PORT, "127.0.0.1", () => console.log(`files on http://127.0.0.1:${PORT}`));
