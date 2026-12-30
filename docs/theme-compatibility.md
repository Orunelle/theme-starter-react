# SDK compatibility

The starter works on theme SDK `2.0.0-alpha.20`. It moved there from alpha.15
with no source changes.

Results from 29 December 2026 on Node 24.21.0, using a fresh copy of the project:

| Build | Unit tests | Preview | Cart | Checkout | Local editor |
| --- | --- | --- | --- | --- | --- |
| Passed | 24 passed | Passed | Passed | Passed | Passed |

## What each check covers

| Check | What must hold |
| --- | --- |
| Build | The SDK pins and lockfile agree. A frozen install, type check, manifest check, `pnpm build` and the managed platform build succeed. Unit tests pass where the theme has any. |
| Preview | The built sample storefront opens its home, catalog, product, cart and checkout pages. The theme's own preview server renders inside a sandboxed frame, and every editor template renders. All of this runs in English and Arabic. |
| Cart | A guest adds a product, changes the quantity, finds it again after a reload and removes it. |
| Checkout | A guest cannot order. After sign-in the guest cart carries over, and one cash-on-delivery order is placed with the right address, delivery option, quantity and total. The cart is then empty. |
| Local editor | `pnpm dev:editor` connects, every template renders in both languages, and removing a home section in the configuration updates the preview. |

Cart and checkout run in English at 1440 px and Arabic at 390 px. An uncaught
page error fails any browser check.

## What they do not cover

- The store is an in-memory fixture ([fixture-store.mjs](../tools/theme-compat/fixture-store.mjs)).
  The real API, stock, payment providers and shipping rates are not exercised.
- Only cash on delivery is tested. Online payment redirects, discounts, offers,
  address editing and recovery of an uncertain order are not.
- The fixture answers 404 for store menus, pages, blog posts and landing page
  embeds, so themes show their fallbacks.
- Nothing compares screenshots. A layout can look wrong and still pass.
- Only Chromium is used.

## Run the checks

```sh
cd tools/theme-compat
pnpm install --frozen-lockfile
pnpm exec playwright install --only-shell chromium
cd ../..
node tools/theme-compat/run.mjs --editor .
```

This takes about two minutes. The project is copied to a temporary folder,
uncommitted edits included, and the copy is deleted at the end. Add
`--report results.json` to keep the details. Set `THEME_COMPAT_CHROMIUM` to use
a Chromium that is already installed. Pull requests run the same command.

The `theme-examples` repository has an identical copy of `tools/theme-compat`.
Change both together.

## Move your theme to a new SDK

1. Set the four `@orunelle/theme-*` dependencies in `package.json` to the same
   exact version, then run `pnpm install` and commit the lockfile.
2. Run the checks with `--sdk <version>`. When the baseline changes, update the
   default in `run.mjs`.

Skip alpha.19: its editor preview crashes for any theme that calls `useQuery`.

## What the starter does not use yet

- **Store languages** (alpha.18). Only `/en` and `/ar` work; other languages
  return 404.
- **Catalog filters, quick add and payment icons** (alpha.19).

`metropolitan` in `theme-examples` has all of these and shares this starter's
structure, so it is the reference for adding them.

The starter has exactly 128 source files, which is the platform limit. Remove or
merge a file under `app/`, `locales/` or `public/` before adding one.
