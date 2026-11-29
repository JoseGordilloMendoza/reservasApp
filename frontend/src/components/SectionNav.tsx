import { useEffect, useState } from "react";
import type { MouseEvent } from "react";

interface Section {
  id: string;
  label: string;
}

/** Which section is on screen, by watching where each one is. The first one until the page scrolls. */
function useSectionInView(ids: string[]): string | undefined {
  const [current, setCurrent] = useState(ids[0]);
  const key = ids.join(" ");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (visible.length) setCurrent(visible[0]!.target.id);
      },
      // A section counts once it reaches the upper part of the screen, under the tabs.
      { rootMargin: "-80px 0px -55% 0px" },
    );
    for (const id of key.split(" ")) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [key]);

  return current;
}

const reducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Tabs that jump to the parts of a long page, stuck to the top while it scrolls. They are links, not
 * tabs that hide content: everything stays on the page, in order, for a screen reader too.
 */
export function SectionNav({ sections, className = "" }: { sections: Section[]; className?: string }) {
  const current = useSectionInView(sections.map((section) => section.id));

  const jump = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    window.history.replaceState(null, "", `#${id}`);
  };

  return (
    <nav aria-label="En esta página" className={`sticky top-2 z-20 ${className}`}>
      <ul className="grid auto-cols-fr grid-flow-col gap-1 rounded-box border border-edge bg-surface/95 p-1 shadow-card-sm backdrop-blur">
        {sections.map((section) => {
          const active = section.id === current;
          return (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={active ? "location" : undefined}
                onClick={(event) => jump(event, section.id)}
                className={
                  "press flex min-h-[44px] items-center justify-center rounded-xl px-3 font-display font-semibold motion-safe:transition-colors " +
                  (active ? "bg-accent text-on-accent" : "text-text hover:bg-accent-soft")
                }
              >
                {section.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
