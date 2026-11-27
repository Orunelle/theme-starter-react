import { useEffect, useState } from "react";
import type { StoreMenu, StoreMenuItem } from "@orunelle/theme-sdk";
import { Icon } from "../icons";
import { useStorefront, type ThemeNodeProps } from "@orunelle/theme-sdk";
import { useText, useHref } from "../../hooks/useThemeSettings";
import { ThemeLink } from "../common/ThemeLink";
import { sampleContentAllowed, useStoreContent } from "../../lib/publicPage";
export function NavigationLink({ settings }: ThemeNodeProps) {
  const text = useText(),
    href = useHref(),
    { navigation } = useStorefront();
  const { pages } = useStoreContent();
  const configured = String(settings.href ?? "/products");
  const target =
    configured === "/pages/journal" &&
    !pages?.some((page) => page.handle === "journal")
      ? "/blog"
      : configured;
  if (
    target.startsWith("/pages/") &&
    !sampleContentAllowed(pages) &&
    !pages?.some(
      (page) => `/pages/${page.handle}` === target.split(/[?#]/)[0],
    ) &&
    !navigation?.some((item) => "/" + item.path === target)
  )
    return (
      <span className="metropolitan-unconfigured-link">
        {text(settings, "title")}
      </span>
    );
  return <ThemeLink href={href(target)}>{text(settings, "title")}</ThemeLink>;
}

export function FooterColumn({ id, settings, children }: ThemeNodeProps) {
  const text = useText();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 700px)");
    const update = () => setOpen(!media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return (
    <section className="metropolitan-footer-column">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`footer-${id}`}
          onClick={() => setOpen(!open)}
        >
          {text(settings, "title")}
          <Icon name="plus" size={16} />
        </button>
      </h2>
      <div id={`footer-${id}`} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/** Menu hrefs are already localized by Orunelle; preserve external and contact links. */
export function StoreMenuLinks({ items }: { items: readonly StoreMenuItem[] }) {
  return (
    <>
      {items.map((item, i) => (
        <div className="mp-store-menu-item" key={`${item.href}-${i}`}>
          {item.children?.length ? (
            <details>
              <summary dir="auto">{item.label}</summary>
              {item.href ? (
                <ThemeLink href={item.href}>{item.label}</ThemeLink>
              ) : null}
              <StoreMenuLinks items={item.children} />
            </details>
          ) : item.href ? (
            <ThemeLink href={item.href}>{item.label}</ThemeLink>
          ) : (
            <span dir="auto">{item.label}</span>
          )}
        </div>
      ))}
    </>
  );
}

export function StoreFooterMenu({ menu }: { menu: StoreMenu }) {
  const groups = menu.items.filter((item) => item.children?.length);
  const loose = menu.items.filter((item) => !item.children?.length);
  return (
    <>
      {loose.length ? (
        <div className="mp-footer-column">
          <h2 dir="auto">{menu.title}</h2>
          <StoreMenuLinks items={loose} />
        </div>
      ) : null}
      {groups.map((item, i) => (
        <div className="mp-footer-column" key={`${item.href}-${i}`}>
          <h2 dir="auto">
            {item.href ? (
              <ThemeLink href={item.href}>{item.label}</ThemeLink>
            ) : (
              item.label
            )}
          </h2>
          <StoreMenuLinks items={item.children ?? []} />
        </div>
      ))}
    </>
  );
}
