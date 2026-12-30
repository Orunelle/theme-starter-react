// Browser checks for a built theme. Every request that is not to this machine
// is blocked, so a theme cannot reach a live service from here.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { chromium } from "playwright";
import {
  credentials,
  productHandle,
  productNames,
  shippingMinor,
  startFixtureStore,
  storeId,
  unitPriceMinor,
} from "./fixture-store.mjs";

const timeout = 30000;
const label = {
  addToCart: { en: /add to (cart|bag)/i, ar: /أضف إلى (السلة|الحقيبة)/ },
  update: { en: /^update( quantity)?$/i, ar: /^تحديث( الكمية)?$/ },
  placeOrder: { en: /^place order$/i, ar: /^تأكيد الطلب$/ },
};
const views = [
  { locale: "en", width: 1440, height: 950 },
  { locale: "ar", width: 390, height: 844 },
];

/** The environment for theme processes: no tokens or other inherited values. */
export const cleanEnvironment = (extra = {}) => ({
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  LANG: "C.UTF-8",
  CI: "1",
  ...extra,
});

async function freePorts() {
  // The editor listens on the port after the storefront's.
  for (;;) {
    const first = createServer();
    await new Promise((ready) => first.listen(0, "127.0.0.1", ready));
    const { port } = first.address();
    const next = createServer();
    const free =
      port < 65535 &&
      (await new Promise((done) => {
        next.once("error", () => done(false));
        next.listen(port + 1, "127.0.0.1", () => done(true));
      }));
    await new Promise((done) => first.close(done));
    if (free) await new Promise((done) => next.close(done));
    if (free) return port;
  }
}

/** Starts a server process and waits until `ready` accepts its output. */
async function startProcess(command, args, options, ready) {
  const child = spawn(command, args, {
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
  let output = "";
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const gone = new Promise((done) => child.once("exit", done));
      const signal = (name) => {
        try {
          process.kill(-child.pid, name);
        } catch {}
      };
      signal("SIGTERM");
      const force = setTimeout(signal, 3000, "SIGKILL");
      await gone;
      clearTimeout(force);
    }
  };
  try {
    const value = await new Promise((done, fail) => {
      const late = setTimeout(
        () => fail(new Error(`Server did not start: ${output.slice(-3000)}`)),
        90000,
      );
      const read = (part) => {
        output += part;
        const found = ready(output);
        if (found) {
          clearTimeout(late);
          done(found);
        }
      };
      child.stdout.on("data", read);
      child.stderr.on("data", read);
      child.once("error", fail);
      child.once("exit", () => {
        clearTimeout(late);
        fail(new Error(`Server exited: ${output.slice(-3000)}`));
      });
    });
    return { value, stop, output: () => output };
  } catch (error) {
    await stop();
    throw error;
  }
}

const launch = () =>
  chromium.launch({
    args: ["--no-sandbox"],
    ...(process.env.THEME_COMPAT_CHROMIUM
      ? { executablePath: process.env.THEME_COMPAT_CHROMIUM }
      : {}),
  });

async function openPage(browser, { width, height } = views[0]) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  context.setDefaultTimeout(timeout);
  const blocked = new Set();
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (["127.0.0.1", "localhost"].includes(url.hostname))
      return route.continue();
    blocked.add(url.hostname);
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page, errors, blocked };
}

async function until(test, message, limit = timeout) {
  const end = Date.now() + limit;
  while (!(await test())) {
    if (Date.now() > end) throw new Error(message);
    await new Promise((done) => setTimeout(done, 50));
  }
}

const digits = (text) =>
  text
    .replace(/[٠-٩]/g, (digit) => "٠١٢٣٤٥٦٧٨٩".indexOf(digit))
    .replace(/[,٬\u066b.]/g, "");
const pounds = (minor) => String(minor / 100);

/** The local sample storefront and every editor template, in both languages. */
export async function checkPreview({ project, artifact }) {
  const manifest = JSON.parse(
    await readFile(join(project, "orunelle.theme.json")),
  );
  const templates = Object.keys(manifest.editor?.templates ?? {});
  assert(templates.length, "The theme has no editor templates.");
  const browser = await launch();
  const servers = [];
  try {
    const port = await freePorts();
    servers.push(
      await startProcess(
        join(project, "node_modules/.bin/orunelle-theme"),
        ["preview", "--output", artifact, "--port", String(port)],
        { cwd: project, env: cleanEnvironment() },
        (output) => output.includes("Local built preview"),
      ),
    );
    const origin = `http://127.0.0.1:${port}`;
    // Themes may bring their own sample catalog, so take a product from it.
    const catalog = await (await fetch(`${origin}/en/products`)).text();
    const sample = /href="\/en(\/products\/[^"?#/]+)"/.exec(catalog)?.[1];
    assert(sample, "The sample catalog links to no product");
    const pages = ["", "/products", sample, "/cart", "/checkout"];
    for (const view of views) {
      const { context, page, errors } = await openPage(browser, view);
      for (const path of pages) {
        const response = await page.goto(`${origin}/${view.locale}${path}`);
        assert.equal(response.status(), 200, `Sample page ${path || "/"}`);
        assert.equal(
          await page.locator("html").getAttribute("dir"),
          view.locale === "ar" ? "rtl" : "ltr",
        );
        assert(
          (await page.locator("body").innerText()).trim(),
          `Sample page ${path || "/"} is empty`,
        );
      }
      assert.deepEqual(errors, [], "Sample storefront errors");
      await context.close();
    }

    const host = await startProcess(
      process.execPath,
      [
        fileURLToPath(new URL("preview-host.mjs", import.meta.url)),
        project,
        artifact,
      ],
      { cwd: project, env: cleanEnvironment() },
      (output) => /\{"origin":"([^"]+)"\}/.exec(output)?.[1],
    );
    servers.push(host);
    const { context, page, errors } = await openPage(browser);
    const framed = page.waitForResponse((item) => item.url().endsWith("/frame"));
    await page.goto(host.value);
    assert.equal(
      (await framed).status(),
      200,
      `Editor preview render: ${host.output().slice(-1500)}`,
    );
    await until(
      () =>
        page.evaluate(() =>
          Promise.race([
            window.ready,
            new Promise((done) => setTimeout(done, 100, false)),
          ]),
        ),
      `Editor preview never became interactive: ${errors.join("; ")}`,
    );
    const frame = page.frames().find((item) => item.url().endsWith("/frame"));
    for (const locale of ["en", "ar"])
      for (const template of templates) {
        const result = await page.evaluate(
          ([name, language]) =>
            Promise.race([
              window.show(name, language),
              new Promise((done) => setTimeout(done, 20000, "no reply")),
            ]),
          [template, locale],
        );
        assert.equal(result, "ack", `Editor template ${template} (${locale})`);
        assert.equal(await frame.locator("html").getAttribute("lang"), locale);
        assert(
          (await frame.locator("body").innerText()).trim(),
          `Editor template ${template} (${locale}) is empty`,
        );
      }
    assert.deepEqual(errors, [], "Editor preview errors");
    await context.close();
    return { samplePages: pages.length * views.length, templates };
  } finally {
    await browser.close();
    for (const server of servers) await server.stop();
  }
}

/** Runs `use` for each view against the built theme and the in-memory store. */
async function withStore({ artifact }, use) {
  const metadata = JSON.parse(await readFile(join(artifact, "artifact.json")));
  const store = await startFixtureStore();
  const port = await freePorts();
  const origin = `http://127.0.0.1:${port}`;
  let server, browser;
  try {
    server = await startProcess(
      process.execPath,
      [join(artifact, "serve-node.mjs")],
      {
        env: cleanEnvironment({
          PORT: String(port),
          ORUNELLE_SERVER_ENTRY: join(artifact, "storefront/server/server.js"),
          ORUNELLE_CLIENT_ASSETS: join(artifact, "storefront/client"),
          ORUNELLE_STOREFRONT_BINDINGS: JSON.stringify([
            {
              origin,
              apiOrigin: store.origin,
              store: {
                id: storeId,
                slug: "fixture",
                name: { en: "Fixture store", ar: "متجر تجريبي" },
              },
              release: "theme-compat",
              configurationRevision: 1,
              currency: "EGP",
              market: "EG",
              configuration: { ...metadata.defaults, installationId: storeId },
            },
          ]),
        }),
      },
      (output) => output.includes('"origin"'),
    );
    browser = await launch();
    const unhandled = new Set(),
      blocked = new Set();
    for (const view of views) {
      store.reset();
      const session = await openPage(browser, view);
      const { page, errors, context } = session;
      const { locale } = view;
      try {
        await use({
          store,
          page,
          locale,
          origin,
          open: async (path) => {
            // The session refresh runs after hydration, so forms are live.
            const before = store.sent("POST", "/auth/refresh").length;
            const response = await page.goto(`${origin}/${locale}${path}`);
            assert.equal(response.status(), 200, `${path} (${locale})`);
            await until(
              () => store.sent("POST", "/auth/refresh").length > before,
              `${path} (${locale}) did not hydrate: ${errors.join("; ")}`,
            );
            await page.waitForLoadState("networkidle");
          },
        });
        assert.deepEqual(errors, [], `Page errors (${locale})`);
      } catch (error) {
        const text = await page
          .locator("body")
          .innerText()
          .catch(() => "");
        error.message += `\n[${locale} ${page.url()}]\nPage errors: ${errors.join("; ") || "none"}\nPage text: ${text.slice(0, 1200)}`;
        throw error;
      }
      for (const item of store.state.unhandled) unhandled.add(item);
      for (const host of session.blocked) blocked.add(host);
      await context.close();
    }
    return {
      views: views.map((view) => `${view.locale} ${view.width}px`),
      // Optional reads the in-memory store answers with 404.
      optionalReads: [...unhandled].sort(),
      blockedHosts: [...blocked].sort(),
    };
  } finally {
    await browser?.close();
    await server?.stop();
    await store.close();
  }
}

async function addToCart({ open, page, store, locale }) {
  await open(`/products/${productHandle}`);
  await page
    .getByRole("heading", { name: productNames[locale] })
    .first()
    .waitFor();
  const option = page.getByRole("button", { name: /^Natural/ }).first();
  if (
    (await option.count()) &&
    (await option.getAttribute("aria-pressed")) === "false"
  )
    await option.click();
  await page
    .getByRole("button", { name: label.addToCart[locale], disabled: false })
    .first()
    .click();
  await until(
    () => store.sent("POST", "/cart/items").length,
    "Add to cart sent no request",
  );
  assert.deepEqual(
    store.sent("POST", "/cart/items").map((item) => item.body),
    [{ variantId: "oak-natural", quantity: 1 }],
  );
}
const quantity = (page) =>
  page.locator('input[type="number"]:visible').first();
async function changeQuantity({ open, page, store, locale }) {
  await open("/cart");
  await quantity(page).fill("2");
  await page
    .getByRole("button", { name: label.update[locale] })
    .filter({ visible: true })
    .first()
    .click();
  const change = () => store.sent("PATCH", "/cart/items/line-oak-natural");
  await until(() => change().length, "Quantity change sent no request");
  assert.deepEqual(
    change().map((item) => item.body),
    [{ quantity: 2 }],
  );
}

/** A guest adds, changes, keeps and removes a cart line. */
export const checkCart = (theme) =>
  withStore(theme, async (shop) => {
    const { open, page, store, locale } = shop;
    await addToCart(shop);
    await changeQuantity(shop);
    await open("/cart");
    assert.equal(await quantity(page).inputValue(), "2", "Cart after reload");
    await page
      .locator(`a[href="/${locale}/checkout"]:visible`)
      .first()
      .waitFor();
    await page
      .getByRole("button", { name: locale === "ar" ? /^(حذف|إزالة)/ : /^remove/i })
      .filter({ visible: true })
      .first()
      .click();
    await until(
      () => store.sent("DELETE", "/cart/items/line-oak-natural").length,
      "Removing the line sent no request",
    );
    await quantity(page).waitFor({ state: "detached" });
    await open("/cart");
    assert.equal(await quantity(page).count(), 0, "Cart after removal");
  });

/** A guest signs in with a cart and places one cash-on-delivery order. */
export const checkCheckout = (theme) =>
  withStore(theme, async (shop) => {
    const { open, page, store, locale } = shop;
    await addToCart(shop);
    await changeQuantity(shop);
    await page.locator(`a[href="/${locale}/checkout"]:visible`).first().click();
    await page.waitForURL(`**/${locale}/checkout`);
    const place = page.getByRole("button", { name: label.placeOrder[locale] });
    await page
      .locator(`a[href^="/${locale}/login"]:visible`)
      .first()
      .waitFor();
    assert(
      !(await place.count()) || (await place.first().isDisabled()),
      "A guest can place an order",
    );

    await open("/login");
    const form = page.locator('form:has(input[name="password"])');
    await form.locator('input[name="email"]').fill(credentials.email);
    await form.locator('input[name="password"]').fill(credentials.password);
    await form.locator('input[name="password"]').press("Enter");
    await until(() => store.state.merged === 1, "Guest cart was not merged");

    await open("/checkout");
    const pick = async (value) => {
      const radio = page.locator(`input[type="radio"][value="${value}"]`);
      const select = page.locator(`select:has(option[value="${value}"])`);
      await radio.or(select).first().waitFor({ state: "attached" });
      if (await radio.count()) await radio.first().check({ force: true });
      else await select.first().selectOption(value);
    };
    await pick("address-1");
    await pick("standard");
    await pick("cod");
    const total = unitPriceMinor * 2 + shippingMinor;
    await until(
      async () =>
        digits(await page.locator("body").innerText()).includes(pounds(total)),
      `Checkout does not show the total ${pounds(total)}`,
    );
    await until(() => place.first().isEnabled(), "Order cannot be placed");
    await place.first().click();
    await until(() => store.state.orders.length, "No order was created");
    const [order] = store.state.orders;
    await page.getByText(order.orderNumber).first().waitFor();
    assert.deepEqual(
      store.sent("POST", "/orders/checkout").map((item) => item.body),
      [
        {
          addressId: "address-1",
          shippingOptionId: "standard",
          paymentMethod: "cod",
          expectedTotalMinor: total,
        },
      ],
    );
    assert.equal(order.items[0].quantity, 2);
    await open("/cart");
    assert.equal(await quantity(page).count(), 0, "Cart after the order");
  });

/** `orunelle-theme dev --editor`: open it, tour the templates, apply an edit. */
export async function checkEditor({ project }) {
  const port = await freePorts();
  const server = await startProcess(
    join(project, "node_modules/.bin/orunelle-theme"),
    ["dev", "--editor", "--port", String(port)],
    { cwd: project, env: cleanEnvironment() },
    (output) => /Local composition editor: (\S+)/.exec(output)?.[1],
  );
  let browser;
  try {
    browser = await launch();
    const { page, errors } = await openPage(browser);
    await page.goto(server.value);
    // Vite prepares its dependencies on the first visit and may reload.
    await page
      .getByRole("status")
      .filter({ hasText: /^live$/ })
      .waitFor({ timeout: 90000 });
    const preview = page.frameLocator('iframe[title="Author theme preview"]');
    const nodes = preview.locator("[data-orunelle-node-id]");
    await nodes.first().waitFor();
    const templates = page.getByLabel("Template");
    const names = await templates.locator("option").allInnerTexts();
    const healthy = async (state) => {
      assert.equal(
        await preview.getByText("Preview could not render this draft").count(),
        0,
        state,
      );
      assert.equal(await page.getByRole("alert").count(), 0, state);
    };
    for (const locale of ["ar", "en"]) {
      await page.getByLabel("Language").selectOption(locale);
      await preview.locator(`html[lang="${locale}"]`).waitFor();
      for (const name of names) {
        await templates.selectOption(name);
        await page.waitForTimeout(150);
        assert((await preview.locator("body").innerText()).trim(), name);
        await healthy(`${name} (${locale})`);
      }
    }
    await templates.selectOption("home");
    const editor = page.getByLabel("Configuration JSON");
    const configuration = JSON.parse(await editor.inputValue());
    const [removed] = configuration.templates.home.roots;
    const section = preview.locator(`[data-orunelle-node-id="${removed}"]`);
    await section.first().waitFor({ state: "attached" });
    // A Set visits entries added while it is iterated, so this reaches all levels.
    const family = new Set([removed]);
    for (const id of family)
      for (const child of configuration.nodes.find((node) => node.id === id)
        ?.children ?? [])
        family.add(child);
    configuration.templates.home.roots.shift();
    configuration.nodes = configuration.nodes.filter(
      (node) => !family.has(node.id),
    );
    await editor.fill(JSON.stringify(configuration));
    await page.getByRole("button", { name: "Apply to preview" }).click();
    await section.first().waitFor({ state: "detached" });
    await healthy("Edited draft");
    const storefront = await page.goto(`http://127.0.0.1:${port}/en`);
    assert.equal(storefront.status(), 200, "Development storefront");
    assert.deepEqual(errors, [], "Editor errors");
    return { templates: names, removedSection: removed };
  } catch (error) {
    error.message += `\n${server.output().slice(-2000)}`;
    throw error;
  } finally {
    await browser?.close();
    await server.stop();
  }
}
