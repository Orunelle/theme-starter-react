import { createFileRoute, notFound } from "@tanstack/react-router";
import { blogPostQuery } from "@orunelle/theme-runtime/tanstack";
import { BlogPostView } from "../components/page/PageSingle";
import { STORIES } from "../lib/editorial";
import { PageSingle } from "../components/page/PageSingle";

export const Route = createFileRoute("/$locale/blog/$handle")({
  loader: async ({ context, params }) => {
    const { storefront, queryClient } = context;
    if (storefront.commerce !== "api") {
      if (!STORIES.some((story) => story.slug === params.handle))
        throw notFound();
      return { sample: true as const };
    }
    const post = await queryClient.ensureQueryData(
      blogPostQuery(storefront, {
        handle: params.handle,
        locale: storefront.locale,
      }),
    );
    if (!post) throw notFound();
    return { sample: false as const, post };
  },
  head: ({ loaderData }) =>
    loaderData && !loaderData.sample
      ? {
          meta: [
            { title: loaderData.post.seo.title || loaderData.post.title },
            ...(loaderData.post.seo.description || loaderData.post.excerpt
              ? [
                  {
                    name: "description",
                    content:
                      loaderData.post.seo.description ||
                      loaderData.post.excerpt,
                  },
                ]
              : []),
            ...(loaderData.post.cover
              ? [{ property: "og:image", content: loaderData.post.cover }]
              : []),
          ],
        }
      : {},
  component: Page,
});
function Page() {
  const data = Route.useLoaderData();
  const { handle } = Route.useParams();
  if (data.sample)
    return (
      <PageSingle
        slug="journal"
        story={handle}
        data={{ kind: "content", title: "Journal", paragraphs: [] }}
      />
    );
  return <BlogPostView post={data.post} />;
}
