/* Run after pnpm build. Uses a local API fixture; never writes to a real store. */
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const {
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const { chromium } = require(
  require.resolve("playwright", {
    paths: [
      root,
      path.resolve(root, "../../web/apps/storefront"),
      path.resolve(root, "../web/apps/storefront"),
    ],
  }),
);
const output = path.join(root, ".impeccable/review/store-content");
const storeId = "00000000-0000-4000-8000-000000000001";
const document = [
  { type: "heading", level: 2, children: [{ text: "Thoughtful details" }] },
  {
    type: "paragraph",
    children: [
      { text: "Store-owned content with " },
      { text: "bold styling", marks: ["bold"] },
    ],
  },
  {
    type: "list",
    style: "ordered",
    items: [
      [{ text: "Choose your fabric" }],
      [{ text: "Care for each piece" }],
    ],
  },
  { type: "quote", children: [{ text: "Made to be read." }] },
  {
    type: "image",
    src: "/assets/metropolitan/demo-01-image-with-text-01.webp",
    alt: "Collection details",
  },
];
const page = {
  handle: "about-us",
  title: { en: "Our own story", ar: "قصتنا الخاصة" },
  body: { en: document, ar: document },
  seo: {
    title: { en: "Merchant page SEO", ar: "صفحة المتجر" },
    description: { en: "A merchant-written page.", ar: "صفحة كتبها المتجر." },
  },
  updatedAt: "2026-11-27T00:00:00Z",
};
const posts = ["winter-notes", "fabric-guide"].map((handle, i) => ({
  handle,
  title: {
    en: i ? "Fabric guide" : "Winter notes",
    ar: i ? "دليل الأقمشة" : "حكايات الشتاء",
  },
  excerpt: { en: "A story from the merchant.", ar: "حكاية من المتجر." },
  body: { en: document, ar: document },
  seo: {
    title: { en: "Merchant article SEO", ar: "مقال المتجر" },
    description: { en: "The merchant journal.", ar: "مجلة المتجر." },
  },
  cover: "/assets/metropolitan/demo-01-blog-page-portrait-01.webp",
  author: "Store editor",
  tags: [i ? "Care" : "Style"],
  publishedAt: "2026-11-26T12:00:00Z",
}));
let pages = [page],
  menus = true,
  contentFailure = false;
const requests = [];
const api = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const route = url.pathname.replace("/api/storefront/fixture", "");
  requests.push(route + url.search);
  res.setHeader("content-type", "application/json");
  let data, pagination;
  if (contentFailure && route === "/pages/about-us") {
    res.writeHead(503);
    res.end("{}");
    return;
  }
  if (route === "/pages")
    data = pages.map(({ handle, title }) => ({ handle, title }));
  else if (route.startsWith("/pages/"))
    data = pages.find((p) => p.handle === route.split("/").pop());
  else if (route.startsWith("/menus/") && menus) {
    const locale = url.searchParams.get("locale"),
      ar = locale === "ar";
    data = {
      handle: route.split("/").pop(),
      title: ar ? "معلومات المتجر" : "Store information",
      items: [
        {
          label: ar ? "قصتنا الخاصة" : "Our own story",
          href: `/${locale}/pages/about-us`,
        },
        {
          label: ar ? "المجلة" : "Journal",
          href: `/${locale}/blog`,
          children: [
            {
              label: ar ? "حكايات الشتاء" : "Winter notes",
              href: `/${locale}/blog/winter-notes`,
              children: [
                {
                  label: ar ? "دليل الأقمشة" : "Fabric guide",
                  href: `/${locale}/blog/fabric-guide`,
                },
              ],
            },
          ],
        },
        { label: "Email", href: "mailto:hello@example.test" },
      ],
    };
  } else if (route === "/blog/posts") {
    const tag = url.searchParams.get("tag"),
      number = Number(url.searchParams.get("page") || 1);
    data = tag ? posts.filter((p) => p.tags.includes(tag)) : posts;
    pagination = {
      page: number,
      pages: tag ? 1 : 2,
      total: tag ? data.length : 14,
    };
  } else if (route === "/blog/tags")
    data = [
      { tag: "Style", count: 7 },
      { tag: "Care", count: 7 },
    ];
  else if (route.startsWith("/blog/posts/"))
    data = posts.find((p) => p.handle === route.split("/").pop());
  else if (
    route === "/products" ||
    route === "/collections" ||
    route === "/categories"
  ) {
    data = [];
    pagination = { page: 1, limit: 20, total: 0, pages: 0 };
  } else if (route === "/settings") data = {};
  else if (route === "/cart")
    data = { id: "cart", currency: "USD", version: 1, items: [] };
  if (data === undefined) res.writeHead(404);
  res.end(
    JSON.stringify({
      success: data !== undefined,
      data: data ?? null,
      error: data === undefined ? { code: "NOT_FOUND" } : null,
      meta: {
        requestId: "content-fixture",
        ...(pagination ? { pagination } : {}),
      },
    }),
  );
});
async function freePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
(async () => {
  mkdirSync(output, { recursive: true });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const port = await freePort(),
    origin = `http://127.0.0.1:${port}`;
  const configuration = {
    ...JSON.parse(readFileSync(path.join(root, "defaults.json"))),
    installationId: storeId,
  };
  const bindings = [
    {
      origin,
      apiOrigin: `http://127.0.0.1:${api.address().port}`,
      store: {
        id: storeId,
        slug: "fixture",
        name: { en: "Content test store", ar: "متجر المحتوى" },
      },
      release: "content-test",
      configurationRevision: 1,
      currency: "USD",
      market: "EG",
      indexable: true,
      configuration,
    },
  ];
  const adapter = path.join(
    realpathSync(path.join(root, "node_modules/@orunelle/theme-runtime")),
    "dist/host/serve-node.mjs",
  );
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { serveNode } from ${JSON.stringify(adapter)}; const s = await serveNode({entry:'dist/server/server.js',assets:'dist/client',port:${port}}); process.on('SIGTERM',()=>s.close(()=>process.exit(0)));`,
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        ORUNELLE_STOREFRONT_BINDINGS: JSON.stringify(bindings),
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let logs = "";
  child.stdout.on("data", (c) => (logs += c));
  child.stderr.on("data", (c) => (logs += c));
  let browser;
  try {
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(origin + "/en/blog")).ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    browser = await chromium.launch({
      args: ["--no-sandbox"],
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
        : {}),
    });
    const results = [];
    for (const locale of ["en", "ar"])
      for (const width of [1440, 390]) {
        const context = await browser.newContext({
          viewport: { width, height: 950 },
          reducedMotion: "reduce",
        });
        const tab = await context.newPage(),
          errors = [];
        tab.on("pageerror", (error) => errors.push(error.message));
        async function open(route) {
          console.log(`Checking ${locale} ${width} ${route}`);
          const response = await tab.goto(`${origin}/${locale}${route}`, {
            waitUntil: "domcontentloaded",
            timeout: 15000,
          });
          if (!(await tab.locator("h1").count())) {
            console.error(
              "Missing page heading",
              response.status(),
              (await response.text()).slice(0, 1500),
              requests,
            );
          }
          await tab.locator("h1").first().waitFor({ timeout: 10000 });
          await tab.evaluate(() => document.fonts.ready);
          assert.equal(
            await tab.evaluate(
              () => document.documentElement.scrollWidth > innerWidth,
            ),
            false,
            `overflow ${route} ${locale} ${width}`,
          );
          return response;
        }
        async function capture(name) {
          await tab.evaluate(async () => {
            const images = [...document.images];
            images.forEach((image) => {
              image.loading = "eager";
            });
            await Promise.all(
              images.map((image) => image.decode().catch(() => {})),
            );
          });
          await tab.screenshot({
            path: path.join(output, `${name}-${locale}-${width}.png`),
            fullPage: true,
          });
        }
        assert.equal((await open("/pages/about-us")).status(), 200);
        assert.equal(
          await tab.locator("h1").innerText(),
          locale === "ar" ? "قصتنا الخاصة" : "Our own story",
        );
        assert.equal(
          await tab.title(),
          locale === "ar" ? "صفحة المتجر" : "Merchant page SEO",
        );
        assert.equal(
          await tab.locator(".mp-rich strong").innerText(),
          "bold styling",
        );
        assert.equal(await tab.locator(".mp-rich ol li").count(), 2);
        await capture("page");
        await tab
          .getByRole("button", {
            name: locale === "ar" ? "القائمة" : "Menu",
            exact: true,
          })
          .click();
        const navigation = tab.locator(".mp-side-navigation");
        assert.equal(
          await navigation
            .locator(`a[href="/${locale}/pages/about-us"]`)
            .count(),
          1,
        );
        assert.equal(
          await navigation
            .locator('a[href="mailto:hello@example.test"]')
            .count(),
          1,
        );
        await navigation
          .getByText(locale === "ar" ? "المجلة" : "Journal", { exact: true })
          .first()
          .click();
        await navigation
          .getByText(locale === "ar" ? "حكايات الشتاء" : "Winter notes", {
            exact: true,
          })
          .first()
          .click();
        assert(
          await navigation
            .getByRole("link", {
              name: locale === "ar" ? "دليل الأقمشة" : "Fabric guide",
            })
            .isVisible(),
        );
        await tab.keyboard.press("Escape");
        await open("/blog");
        assert.equal(await tab.locator(".mp-store-blog-grid > li").count(), 2);
        await capture("blog");
        await tab.getByRole("link", { name: "Style", exact: true }).click();
        await tab.waitForURL(/tag=Style/);
        await tab
          .locator(".mp-store-blog-grid > li")
          .nth(1)
          .waitFor({ state: "detached" });
        assert.equal(await tab.locator(".mp-store-blog-grid > li").count(), 1);
        await open("/blog?page=2");
        assert.match(
          await tab
            .getByRole("link", { name: locale === "ar" ? "الأحدث" : "Newer" })
            .getAttribute("href"),
          /page=1/,
        );
        await open("/blog/winter-notes");
        assert.equal(
          await tab.title(),
          locale === "ar" ? "مقال المتجر" : "Merchant article SEO",
        );
        assert.equal(
          await tab.locator(".mp-rich h2").innerText(),
          "Thoughtful details",
        );
        await capture("article");
        assert.equal((await open("/blog/missing")).status(), 404);
        assert.equal((await open("/pages/our-stores")).status(), 404);
        await open("/blogs/winter-notes");
        assert.equal(
          new URL(tab.url()).pathname,
          `/${locale}/blog/winter-notes`,
        );
        await open("/pages/journal");
        assert.equal(new URL(tab.url()).pathname, `/${locale}/blog`);
        assert.equal((await open("/blog?page=-1")).status(), 404);
        await tab.goto(`${origin}/${locale}`);
        await tab.locator(".mp-journal-card").first().waitFor();
        assert.equal(
          await tab.locator(".mp-journal-card").first().getAttribute("href"),
          `/${locale}/blog/winter-notes`,
        );
        assert.deepEqual(errors, []);
        results.push({ locale, width, passed: true });
        await context.close();
      }
    // Merchant absence permits the sample page; API failures must never do so.
    menus = false;
    let response = await fetch(origin + "/en/pages/about-us");
    assert((await response.text()).includes("Store pages"));
    pages = [];
    response = await fetch(origin + "/en/pages/about-us");
    assert.equal(response.status, 200);
    assert((await response.text()).includes("Room for your own point of view"));
    pages = [page];
    contentFailure = true;
    response = await fetch(origin + "/en/pages/about-us");
    assert.equal(response.status, 500);
    assert(requests.some((r) => r.includes("tag=Style")));
    writeFileSync(
      path.join(output, "results.json"),
      JSON.stringify({ results, requests }, null, 2),
    );
    console.log(
      JSON.stringify(
        { results, fallback: "passed", apiFailure: "passed" },
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(error);
    console.error(logs.slice(-5000));
    throw error;
  } finally {
    await browser?.close();
    child.kill("SIGTERM");
    api.closeAllConnections();
    await new Promise((resolve) => api.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
