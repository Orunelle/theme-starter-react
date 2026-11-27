import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  blogPostsQuery,
  blogTagsQuery,
} from "@orunelle/theme-runtime/tanstack";
import { BlogIndex } from "../components/page/PageSingle";
import { PageSingle } from "../components/page/PageSingle";

import { blogSearch } from "../lib/publicPage";

export const Route = createFileRoute("/$locale/blog/")({
  // Search validation errors are wrapped by the router; raise 404 in beforeLoad.
  validateSearch: (
    input,
  ): ReturnType<typeof blogSearch> & { invalid?: true } => {
    try {
      return blogSearch(input);
    } catch {
      return { invalid: true };
    }
  },
  beforeLoad: ({ search }) => {
    if (search.invalid) throw notFound();
  },
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const { storefront, queryClient } = context;
    // Previews show Metropolitan's sample journal.
    if (storefront.commerce !== "api") return { sample: true as const };
    const [posts, tags] = await Promise.all([
      queryClient.ensureQueryData(
        blogPostsQuery(storefront, {
          locale: storefront.locale,
          page: deps.page ?? 1,
          limit: 12,
          tag: deps.tag ?? "",
        }),
      ),
      queryClient.ensureQueryData(blogTagsQuery(storefront)).catch(() => []),
    ]);
    return { sample: false as const, posts, tags, tag: deps.tag ?? "" };
  },
  head: ({ params }) => ({
    meta: [{ title: params.locale === "ar" ? "المدونة" : "Journal" }],
  }),
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  if (data.sample)
    return (
      <PageSingle
        slug="journal"
        data={{ kind: "content", title: "Journal", paragraphs: [] }}
      />
    );
  return <BlogIndex posts={data.posts} tags={data.tags} tag={data.tag} />;
}
