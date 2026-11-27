import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import {
  storePageQuery,
  storePagesQuery,
} from "@orunelle/theme-runtime/tanstack";
import { pageQuery } from "../lib/catalog";
import { sampleContentAllowed } from "../lib/publicPage";
import { ProductListPage } from "../components/product/ProductListPage";
import { CollectionListPage } from "../components/collection/CollectionListPage";
import { PageSingle } from "../components/page/PageSingle";
import { StorePageView } from "../components/page/PageSingle";
import { pageSearch } from "../lib/publicPage";
export const Route = createFileRoute("/$locale/pages/$slug")({
  validateSearch: pageSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps, params }) => {
    const { storefront, queryClient } = context;
    if (storefront.commerce === "api") {
      // The merchant's own page wins; sample pages only while the store has none.
      const page = await queryClient.ensureQueryData(
        storePageQuery(storefront, {
          handle: params.slug,
          locale: storefront.locale,
        }),
      );
      if (page) return { store: page };
      if (params.slug === "journal" || params.slug === "blog")
        throw redirect({
          to: "/$locale/blog",
          params: { locale: storefront.locale },
          search: {},
          statusCode: 301,
        });
      const pages = await queryClient.ensureQueryData(
        storePagesQuery(storefront, { locale: storefront.locale }),
      );
      if (!sampleContentAllowed(pages)) throw notFound();
    }
    const data = await queryClient.ensureQueryData(
      pageQuery(storefront, {
        kind: "content",
        locale: storefront.locale,
        ...deps,
        slug: params.slug,
      }),
    );
    return { data };
  },
  head: ({ loaderData }) =>
    loaderData && "store" in loaderData && loaderData.store
      ? {
          meta: [
            { title: loaderData.store.seo.title || loaderData.store.title },
            ...(loaderData.store.seo.description
              ? [
                  {
                    name: "description",
                    content: loaderData.store.seo.description,
                  },
                ]
              : []),
          ],
        }
      : loaderData && "data" in loaderData && loaderData.data
        ? { meta: [{ title: loaderData.data.title }] }
        : {},
  component: Page,
});
function Page() {
  const loaded = Route.useLoaderData();
  if ("store" in loaded && loaded.store)
    return <StorePageView page={loaded.store} />;
  if (!("data" in loaded) || !loaded.data) return null;
  const data = loaded.data;
  if (data.kind === "catalog") return <ProductListPage data={data} />;
  if (data.kind === "collections") return <CollectionListPage data={data} />;
  if (data.kind === "content") return <PageSingle data={data} />;
  return null;
}
