// Serves a built theme's editor preview the way the merchant editor does: the
// theme's own preview server renders the document inside a sandboxed frame, and
// this page sends it configuration snapshots over a message port.
// Usage: node preview-host.mjs <project> <artifact>
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const [project, artifact] = process.argv.slice(2).map((path) => resolve(path));
const metadata = JSON.parse(await readFile(join(artifact, "artifact.json")));
const secret = randomBytes(32).toString("hex");
process.env.ORUNELLE_PREVIEW_GATEWAY_SECRET = secret;
process.env.ORUNELLE_PREVIEW_ARTIFACT = JSON.stringify(metadata);
const { default: preview } = await import(
  pathToFileURL(join(artifact, "preview/server/server.js")).href
);
const { fixtureProducts, resolveFixtureContext } = await import(
  pathToFileURL(
    join(project, "node_modules/@orunelle/theme-runtime/dist/fixtures.js"),
  ).href
);

const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};
const assets = join(artifact, "preview/client");
let bootstrap;

const page = () => `<!doctype html><title>Preview host</title>
<style>html,body,iframe{margin:0;width:100%;height:100%;border:0}</style>
<iframe sandbox="allow-scripts" src="/frame"></iframe>
<script>
const frame = document.querySelector("iframe");
const configuration = ${JSON.stringify(bootstrap.configuration).replace(/</g, "\\u003c")};
const documentId = crypto.randomUUID();
let port, sessionId, sequence = 0, waiting;
window.ready = new Promise((done) => {
  addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.data?.type !== "orunelle.preview.boot") return;
    const channel = new MessageChannel();
    port = channel.port1;
    sessionId = event.data.identity.sessionId;
    port.onmessage = ({ data }) => {
      if (data.type === "ready") done(true);
      if (data.type === "ack" && data.sequence === sequence) waiting?.("ack");
      if (data.type === "error") waiting?.(data.code);
    };
    frame.contentWindow.postMessage(
      { type: "orunelle.preview.connect", identity: event.data.identity, documentId, generation: 1 },
      "*", [channel.port2]);
  });
});
window.show = (template, locale) => new Promise((done) => {
  waiting = done;
  port.postMessage({ type: "snapshot", sessionId, documentId, generation: 1, sequence: ++sequence,
    configuration, view: { template, locale, path: "/" + locale }, inspect: false });
});
</script>`;

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return response.end(page());
  }
  if (url.pathname === "/frame") {
    const result = await preview
      .fetch(
        new Request("http://127.0.0.1/__theme-preview/document", {
          method: "POST",
          headers: {
            "x-orunelle-preview-key": secret,
            "x-orunelle-artifact-digest": metadata.artifactDigest,
          },
          body: JSON.stringify(bootstrap),
        }),
      )
      .catch((error) => new Response(String(error?.stack).slice(0, 1200), { status: 500 }));
    if (!result.ok) console.error(await result.clone().text());
    response.writeHead(result.status, {
      "content-type": "text/html; charset=utf-8",
    });
    return response.end(await result.text());
  }
  const file = resolve(assets, `.${decodeURIComponent(url.pathname)}`);
  const bytes = file.startsWith(assets + sep)
    ? await readFile(file).catch(() => null)
    : null;
  response.writeHead(bytes ? 200 : 404, {
    "content-type": types[extname(file)] ?? "application/octet-stream",
    // The sandboxed frame has an opaque origin.
    "access-control-allow-origin": "*",
  });
  response.end(bytes);
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const origin = `http://127.0.0.1:${server.address().port}`;
const context = resolveFixtureContext(new Request(origin));
const installationId = randomUUID();
bootstrap = {
  identity: {
    protocol: 1,
    sessionId: randomUUID(),
    nonce: randomBytes(32).toString("base64url"),
    storeId: randomUUID(),
    installationId,
    releaseId: randomUUID(),
    artifactDigest: metadata.artifactDigest,
    expiresAt: Date.now() + 10 * 60 * 1000,
    editorOrigin: origin,
  },
  manifest: metadata.manifest,
  configuration: { ...metadata.defaults, installationId },
  storefront: {
    ...context,
    origin,
    mode: "preview",
    commerce: "fixture",
    currency: "EGP",
    market: "EG",
  },
  products: [...fixtureProducts(context)],
  resources: [],
  media: [],
  assetBase: "/",
};
console.log(JSON.stringify({ origin }));
