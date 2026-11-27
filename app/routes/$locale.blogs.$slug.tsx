import { createFileRoute, redirect } from "@tanstack/react-router";
// Old journal links: the blog lives at /blog.
export const Route = createFileRoute("/$locale/blogs/$slug")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$locale/blog/$handle",
      params: { locale: params.locale, handle: params.slug },
      statusCode: 301,
    });
  },
});
