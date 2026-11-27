import { useMatch, notFound } from "@tanstack/react-router";
import type { BlogPostPage, StoreMenu } from "@orunelle/theme-sdk";

export function pageSearch(input: Record<string, unknown>) {
  const page = input.page === undefined ? 1 : Number(input.page);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000 ||
    (input.q !== undefined &&
      (typeof input.q !== "string" || input.q.length > 200))
  )
    throw notFound();
  return {
    ...(input.page !== undefined ? { page } : {}),
    ...(typeof input.q === "string" ? { q: input.q } : {}),
  };
}

export function blogSearch(input: Record<string, unknown>) {
  const { page } = pageSearch(input);
  if (
    input.tag !== undefined &&
    (typeof input.tag !== "string" || input.tag.length > 40)
  )
    throw notFound();
  return {
    ...(page !== undefined ? { page } : {}),
    ...(typeof input.tag === "string" ? { tag: input.tag } : {}),
  };
}

export interface StoreContent {
  mainMenu: StoreMenu | null;
  footerMenu: StoreMenu | null;
  pages: { handle: string; title: string }[] | null;
  posts: BlogPostPage | null;
}

const empty: StoreContent = {
  mainMenu: null,
  footerMenu: null,
  pages: null,
  posts: null,
};

/** The locale loader owns this data; editor previews keep their sample content. */
export function useStoreContent(): StoreContent {
  const match = useMatch({ from: "/$locale", shouldThrow: false });
  return (match?.loaderData as StoreContent | undefined) ?? empty;
}

export function sampleContentAllowed(pages: StoreContent["pages"]) {
  return !pages?.length;
}

export function pageLinkAvailable(pages: StoreContent["pages"], href: string) {
  return (
    !href.startsWith("/pages/") ||
    sampleContentAllowed(pages) ||
    pages?.some((page) => `/pages/${page.handle}` === href.split(/[?#]/)[0]) ===
      true
  );
}
