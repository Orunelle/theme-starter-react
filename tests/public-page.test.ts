import { describe, expect, it } from "vitest";
import {
  blogSearch,
  pageLinkAvailable,
  pageSearch,
  sampleContentAllowed,
} from "../app/lib/publicPage";
import en from "../locales/en.json";
import ar from "../locales/ar.json";

describe("public page navigation", () => {
  it("keeps omitted search parameters optional and preserves valid searches", () => {
    expect(pageSearch({})).toEqual({});
    expect(pageSearch({ page: "2", q: "chair" })).toEqual({
      page: 2,
      q: "chair",
    });
  });

  it("rejects invalid page numbers and oversized/non-string search terms", () => {
    for (const input of [
      { page: 0 },
      { page: -1 },
      { page: 1.5 },
      { page: 10001 },
      { q: 5 },
      { q: "x".repeat(201) },
    ])
      expect(() => pageSearch(input)).toThrow();
  });
});

describe("store content navigation", () => {
  it("validates blog pagination and tags without retaining unrelated search parameters", () => {
    expect(blogSearch({})).toEqual({});
    expect(blogSearch({ page: "2", tag: "Style", q: "ignored" })).toEqual({
      page: 2,
      tag: "Style",
    });
    for (const input of [
      { page: 0 },
      { page: 1.5 },
      { page: 10001 },
      { tag: [] },
      { tag: "x".repeat(41) },
    ])
      expect(() => blogSearch(input)).toThrow();
  });

  it("keeps sample information only until the merchant publishes pages", () => {
    expect(sampleContentAllowed(null)).toBe(true);
    expect(sampleContentAllowed([])).toBe(true);
    const pages = [{ handle: "about-us", title: "Our own story" }];
    expect(sampleContentAllowed(pages)).toBe(false);
    expect(pageLinkAvailable(pages, "/pages/about-us?section=team")).toBe(true);
    expect(pageLinkAvailable(pages, "/pages/our-stores")).toBe(false);
    expect(pageLinkAvailable(pages, "/blog")).toBe(true);
    expect(pageLinkAvailable([], "/pages/our-stores")).toBe(true);
  });
});

describe("theme translations", () => {
  it("ships matching, nonempty English and Arabic dictionaries", () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    expect(Object.values(ar).every((text) => text.trim().length > 0)).toBe(
      true,
    );
    expect(ar["purchase.unavailable"]).not.toEqual(en["purchase.unavailable"]);
  });
});
