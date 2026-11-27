import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";
import {
  StorefrontProvider,
  type StorefrontContext,
} from "@orunelle/theme-sdk";
import { resolveTheme } from "@orunelle/theme-engine";
import {
  blogPostsQuery,
  storeMenuQuery,
  storePagesQuery,
} from "@orunelle/theme-runtime/tanstack";
import type { StoreContent } from "../lib/publicPage";
import definition from "../theme";

const theme = resolveTheme(definition);
export const Route = createFileRoute("/$locale")({
  beforeLoad: ({ params, context }) => {
    if (params.locale !== "en" && params.locale !== "ar") throw notFound();
    const storefront: StorefrontContext = {
      ...context.storefront,
      locale: params.locale,
      ...(context.storefront.commerce !== "api"
        ? {
            currency: "USD",
            market: "US",
            store: {
              ...context.storefront.store,
              name: { en: "Metropolitan Demo", ar: "متروبوليتان التجريبي" },
            },
          }
        : {}),
      ...(context.storefront.commerce === "fixture" &&
      !context.storefront.configuration &&
      theme.defaults
        ? {
            configuration: {
              ...theme.defaults,
              installationId: "00000000-0000-4000-8000-000000000001",
            },
          }
        : {}),
    };
    return { storefront };
  },
  loader: async ({ context }): Promise<StoreContent> => {
    const { storefront, queryClient } = context;
    if (storefront.commerce !== "api")
      return { mainMenu: null, footerMenu: null, pages: null, posts: null };
    const locale = storefront.locale;
    const optional = <T,>(promise: Promise<T>) => promise.catch(() => null);
    const [mainMenu, footerMenu, pages, posts] = await Promise.all([
      optional(
        queryClient.ensureQueryData(
          storeMenuQuery(storefront, { handle: "main-menu", locale }),
        ),
      ),
      optional(
        queryClient.ensureQueryData(
          storeMenuQuery(storefront, { handle: "footer-menu", locale }),
        ),
      ),
      optional(
        queryClient.ensureQueryData(storePagesQuery(storefront, { locale })),
      ),
      optional(
        queryClient.ensureQueryData(
          blogPostsQuery(storefront, { locale, page: 1, limit: 4, tag: "" }),
        ),
      ),
    ]);
    return { mainMenu, footerMenu, pages, posts };
  },
  component: LocalizedStorefront,
});
function LocalizedStorefront() {
  const { storefront } = Route.useRouteContext();
  const { Layout } = theme.components;
  return (
    <StorefrontProvider
      theme={theme}
      storefront={storefront}
      configuration={storefront.configuration}
      media={storefront.media}
    >
      <Layout>
        <Outlet />
      </Layout>
    </StorefrontProvider>
  );
}
