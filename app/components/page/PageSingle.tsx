import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  RichText,
  type BlogPost,
  type BlogPostPage,
  type StorePage,
  useStorefront,
  useThemeRuntime,
  type RoutePageData,
} from "@orunelle/theme-sdk";
import { useGlobal, useHref } from "../../hooks/useThemeSettings";
import { LOOKS, STORIES, media } from "../../lib/editorial";
import { demoProducts } from "../../lib/demo-data";
import { Image } from "../home/Sections";
import { ProductCard } from "../product/ProductCard";
import { Icon } from "../icons";

export function PageSingle({
  data,
  slug: forced,
  story,
}: {
  data: Extract<RoutePageData, { kind: "content" }>;
  slug?: string;
  story?: string;
}) {
  const { locale, commerce } = useStorefront(),
    { products } = useThemeRuntime(),
    settings = useGlobal(),
    href = useHref(),
    ar = locale === "ar",
    { pathname, searchStr } = useLocation();
  const slug = forced ?? pathname.split("/").filter(Boolean).at(-1) ?? "",
    query = new URLSearchParams(searchStr);
  const [look, setLook] = useState<number | null>(null),
    [filter, setFilter] = useState("all");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const value = new URLSearchParams(searchStr).get("look");
    setLook(
      value !== null &&
        Number.isInteger(Number(value)) &&
        Number(value) >= 0 &&
        Number(value) < LOOKS.length
        ? Number(value)
        : null,
    );
  }, [searchStr]);
  useEffect(() => {
    if (look !== null) {
      dialog.current?.showModal();
      const overflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = overflow;
      };
    }
    dialog.current?.close();
  }, [look]);
  const current = look !== null ? LOOKS[look] : undefined;
  if (slug === "lookbook")
    return (
      <section className="mp-lookbook-page">
        <div className="mp-page-title">
          <h1>{ar ? "دليل الإطلالات" : "Lookbook"}</h1>
          <div className="mp-tabs">
            {["all", "women", "men"].map((k) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                aria-pressed={filter === k}
              >
                {ar
                  ? k === "all"
                    ? "الكل"
                    : k === "women"
                      ? "نساء"
                      : "رجال"
                  : k === "all"
                    ? "All"
                    : k === "women"
                      ? "Women"
                      : "Men"}
              </button>
            ))}
          </div>
        </div>
        <div className="mp-lookbook-grid">
          {LOOKS.map((item, i) =>
            filter === "all" || (filter === "women" ? i < 3 : i >= 3) ? (
              <button
                key={item.slug}
                className="mp-look-card"
                onClick={() => setLook(i)}
                aria-haspopup="dialog"
              >
                <Image value={media(item.image)} alt={item.name[locale]} />
                <h2>{item.name[locale]}</h2>
                <span className="mp-look-open">
                  <Icon name="plus" size={17} />
                </span>
              </button>
            ) : null,
          )}
        </div>
        <dialog
          ref={dialog}
          className="mp-look-dialog"
          onClose={() => setLook(null)}
          onCancel={() => setLook(null)}
          aria-label={current?.name[locale]}
        >
          <button
            className="mp-look-close"
            autoFocus
            onClick={() => setLook(null)}
            aria-label={ar ? "إغلاق الإطلالة" : "Close look"}
          >
            <Icon name="close" />
          </button>
          {current ? (
            <>
              <Image value={media(current.image)} alt={current.name[locale]} />
              <div>
                <h2>{current.name[locale]}</h2>
                {(commerce === "api" ? products : demoProducts)
                  .filter((p) => current.products.includes(p.handle))
                  .map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                <Link className="mp-underlink" to={href("/products")}>
                  {ar ? "تسوق المجموعة" : "Shop the collection"}
                </Link>
              </div>
            </>
          ) : null}
        </dialog>
      </section>
    );
  if (slug === "journal" || slug === "blog") {
    const selected = STORIES.find(
      (s) => s.slug === (story ?? query.get("story")),
    );
    return selected ? (
      <article className="mp-journal-article">
        <header>
          <p>{ar ? "حكايات متروبوليتان" : "Metropolitan Stories"}</p>
          <h1>{selected.title[locale]}</h1>
          <p>{selected.summary[locale]}</p>
        </header>
        <Image value={media(selected.image)} alt={selected.title[locale]} />
        <div>
          <p>
            {ar
              ? "تبدأ الإطلالة المتوازنة باختيار ما يناسبك. امنح كل قطعة مساحة، وجرّب ألوانًا متقاربة، واجمع بين الخامات المختلفة لتصنع طابعك الخاص."
              : "A considered wardrobe starts with the pieces that feel right for you. Give each piece room, try a tonal palette, and bring different textures together to find your own point of view."}
          </p>
          <p>
            {ar
              ? "اكتشف المجموعة وابدأ بالأساسيات التي تستطيع تنسيقها بطرق متعددة."
              : "Explore the collection and start with versatile pieces you can wear in different ways."}
          </p>
          <Link className="mp-underlink" to={href("/blog")}>
            {ar ? "العودة إلى المجلة" : "Back to the journal"}
          </Link>
        </div>
      </article>
    ) : (
      <section className="mp-journal-page">
        <div className="mp-page-title">
          <h1>{ar ? "حكايات متروبوليتان" : "Metropolitan Stories"}</h1>
          <p>
            {ar
              ? "رؤية مختلفة لأسلوبك اليومي."
              : "A different perspective on everyday dressing."}
          </p>
        </div>
        <div className="mp-journal-grid">
          {STORIES.map((s) => (
            <Link
              to={href("/blog/" + s.slug)}
              key={s.slug}
              className="mp-journal-card"
            >
              <Image value={media(s.image)} alt={s.title[locale]} />
              <div>
                <span>{ar ? "إلهام" : "STYLE NOTES"}</span>
                <h2>{s.title[locale]}</h2>
                <p>{s.summary[locale]}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    );
  }
  if (slug === "about-us")
    return (
      <article className="mp-about-page">
        <div className="mp-page-title">
          <h1>{ar ? "من نحن" : "About Us"}</h1>
          <p>
            {ar
              ? "رؤية هادئة للحياة اليومية."
              : "A considered perspective on the everyday."}
          </p>
        </div>
        <Image
          value={media("demo-01-image-with-text-01.webp")}
          alt={ar ? "تفاصيل المجموعة" : "Collection details"}
        />
        <div className="mp-about-copy">
          <h2>
            {ar ? "مساحة لأسلوبك الخاص" : "Room for your own point of view"}
          </h2>
          <p>
            {ar
              ? "نؤمن بأن الأسلوب الشخصي يتشكل مع الوقت. اكتشف قطعًا يمكنك تنسيقها على طريقتك، وإطلالات تمنح المألوف زاوية جديدة."
              : "Personal style takes shape over time. Discover a collection to make your own, with fresh perspectives on familiar silhouettes and everyday dressing."}
          </p>
          <Link to={href("/products")} className="mp-underlink">
            {ar ? "اكتشف المجموعة" : "Explore the collection"}
          </Link>
        </div>
      </article>
    );
  if (slug === "custom-care" || slug === "our-stores")
    return (
      <section className="mp-care-page">
        <div className="mp-page-title">
          <h1>
            {ar
              ? slug === "our-stores"
                ? "متاجرنا"
                : "خدمة العملاء"
              : slug === "our-stores"
                ? "Our Stores"
                : "Customer Care"}
          </h1>
        </div>
        <div className="mp-care-grid">
          <div>
            <h2>{ar ? "تواصل معنا" : "Get in touch"}</h2>
            {settings["contact-email"] ? (
              <a
                className="mp-underlink"
                href={`mailto:${settings["contact-email"]}`}
              >
                {String(settings["contact-email"])}
              </a>
            ) : null}
            {settings["contact-phone"] ? (
              <a
                href={`tel:${String(settings["contact-phone"]).replace(/\s/g, "")}`}
              >
                {String(settings["contact-phone"])}
              </a>
            ) : null}
            <Link className="mp-underlink" to={href("/account/orders")}>
              {ar ? "تتبع طلباتك" : "Track your orders"}
            </Link>
          </div>
          <div>
            <h2>{ar ? "قبل الشراء" : "Before you shop"}</h2>
            {[
              [
                ar ? "كيف أختار المقاس؟" : "How do I choose my size?",
                ar
                  ? "راجع دليل المقاسات وتفاصيل المنتج. إذا احتجت إلى مساعدة فتواصل مع المتجر."
                  : "Check the size guide and product details. Contact the store if you need help.",
              ],
              [
                ar ? "أين طلبي؟" : "Where is my order?",
                ar
                  ? "راجع طلباتك من حسابك للاطلاع على آخر تحديث."
                  : "Sign in to your account to see your order’s latest update.",
              ],
              [
                ar ? "كيف أعتني بالقطعة؟" : "How do I care for my pieces?",
                ar
                  ? "اتبع تعليمات العناية الموجودة على بطاقة المنتج."
                  : "Follow the care instructions on your garment’s label.",
              ],
              [
                ar ? "ما سياسة الاسترجاع؟" : "What is the return policy?",
                ar
                  ? "راجع سياسة الاسترجاع الخاصة بالمتجر قبل إتمام الطلب."
                  : "Check the store’s return policy before placing your order.",
              ],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    );
  return (
    <article className="content-page mp-content-page">
      <h1>{data.title}</h1>
      {data.paragraphs.length ? (
        data.paragraphs.map((p, i) => <p key={i}>{p}</p>)
      ) : (
        <>
          <p>
            {ar
              ? "يرجى التواصل مع المتجر للحصول على السياسة الحالية وتفاصيل المساعدة."
              : "Please contact the store for its current policy and assistance."}
          </p>
          <Link className="mp-underlink" to={href("/pages/custom-care")}>
            {ar ? "خدمة العملاء" : "Customer care"}
          </Link>
        </>
      )}
    </article>
  );
}

function useDate() {
  const { locale } = useStorefront();
  const format = new Intl.DateTimeFormat(
    locale === "ar" ? "ar-EG-u-nu-arab" : "en-GB",
    { dateStyle: "long" },
  );
  return (iso: string) => {
    const date = new Date(iso);
    return iso && !Number.isNaN(date.getTime()) ? format.format(date) : "";
  };
}

/** A page the merchant wrote in the console. */
export function StorePageView({ page }: { page: StorePage }) {
  const { locale } = useStorefront();
  const ar = locale === "ar";
  return (
    <article className="content-page mp-content-page">
      <h1>{page.title}</h1>
      {page.body.length ? (
        <RichText document={page.body} className="mp-rich" />
      ) : (
        <p>
          {ar
            ? "سيضيف المتجر تفاصيل هذه الصفحة قريبًا."
            : "The store will add the details of this page soon."}
        </p>
      )}
    </article>
  );
}

export function BlogIndex({
  posts,
  tags,
  tag,
}: {
  posts: BlogPostPage;
  tags: { tag: string; count: number }[];
  tag: string;
}) {
  const { locale } = useStorefront();
  const ar = locale === "ar",
    date = useDate();
  return (
    <section className="mp-store-blog">
      <header className="mp-page-title">
        <h1>{tag ? `#${tag}` : ar ? "المدونة" : "Journal"}</h1>
        {(tags.length > 0 || tag) && (
          <nav
            className="mp-store-blog__tags"
            aria-label={ar ? "الوسوم" : "Tags"}
          >
            <Link
              to="/$locale/blog"
              params={{ locale }}
              search={{}}
              className="mp-underlink"
              data-active={!tag || undefined}
            >
              {ar ? "الكل" : "All"}
            </Link>
            {tags.map((t) => (
              <Link
                key={t.tag}
                to="/$locale/blog"
                params={{ locale }}
                search={{ tag: t.tag }}
                className="mp-underlink"
                data-active={tag === t.tag || undefined}
              >
                {t.tag}
              </Link>
            ))}
          </nav>
        )}
      </header>
      {posts.items.length ? (
        <ul className="mp-journal-grid mp-store-blog-grid" role="list">
          {posts.items.map((post) => (
            <li key={post.handle}>
              <Link
                to="/$locale/blog/$handle"
                params={{ locale, handle: post.handle }}
                className="mp-journal-card"
              >
                <span className="mp-store-blog__media">
                  {post.cover ? (
                    <img
                      src={post.cover}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className="mp-blog-placeholder" />
                  )}
                </span>
                <div className="mp-store-blog__meta">
                  {post.tags[0] ? <span>{post.tags[0]}</span> : null}
                  <time dateTime={post.publishedAt}>
                    {date(post.publishedAt)}
                  </time>
                </div>
                <h2>{post.title}</h2>
                {post.excerpt ? (
                  <span className="mp-store-blog__excerpt">{post.excerpt}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mp-store-blog__empty">
          {ar ? "لا توجد مقالات بعد." : "No posts yet."}
        </p>
      )}
      {posts.pages > 1 && (
        <nav
          className="mp-store-blog__pager"
          aria-label={ar ? "الصفحات" : "Pages"}
        >
          {posts.page > 1 && (
            <Link
              className="mp-underlink"
              to="/$locale/blog"
              params={{ locale }}
              search={{ page: posts.page - 1, ...(tag ? { tag } : {}) }}
            >
              {ar ? "الأحدث" : "Newer"}
            </Link>
          )}
          {posts.page < posts.pages && (
            <Link
              className="mp-underlink"
              to="/$locale/blog"
              params={{ locale }}
              search={{ page: posts.page + 1, ...(tag ? { tag } : {}) }}
            >
              {ar ? "الأقدم" : "Older"}
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}

export function BlogPostView({ post }: { post: BlogPost }) {
  const { locale } = useStorefront();
  const ar = locale === "ar",
    date = useDate();
  return (
    <article className="mp-journal-article mp-store-post">
      <header>
        <Link
          className="mp-underlink"
          to="/$locale/blog"
          params={{ locale }}
          search={{}}
        >
          {ar ? "كل المقالات" : "All posts"}
        </Link>
        <h1>{post.title}</h1>
        <p className="mp-store-post__meta">
          <time dateTime={post.publishedAt}>{date(post.publishedAt)}</time>
          {post.author ? <span>{post.author}</span> : null}
        </p>
      </header>
      {post.cover ? (
        <figure className="mp-store-post__cover">
          <img src={post.cover} alt="" decoding="async" />
        </figure>
      ) : null}
      <RichText document={post.body} className="mp-rich" />
      {post.tags.length ? (
        <nav
          aria-label={ar ? "الوسوم" : "Tags"}
          className="mp-store-post__tags"
        >
          {post.tags.map((t) => (
            <Link
              key={t}
              to="/$locale/blog"
              params={{ locale }}
              search={{ tag: t }}
              className="mp-underlink"
            >
              {t}
            </Link>
          ))}
        </nav>
      ) : null}
    </article>
  );
}
