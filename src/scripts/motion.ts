/**
 * Site motion: small vanilla takes on the effects in React Bits (reactbits.dev, David Haz), rewritten for this
 * site, no React, no GSAP, no Motion. Credit for the ideas: BlurText, AnimatedContent/FadeContent,
 * SpotlightCard and ScrollReveal. Layout and colours are untouched; this only adds how things arrive and respond.
 *
 *   [data-blur-text]   words un-blur and rise in, staggered (hero h1 only, on load)
 *   [data-reveal]      fades and rises in once (hero only, on load; no scroll-triggered reveals, owner 13 Dec 2026)
 *   [data-stagger]     same, for each direct child in turn
 *   [data-scroll-words] words brighten from grey to white as the block scrolls through the viewport
 *   main .card          a soft lime spotlight follows the pointer (fine pointers only)
 *   [data-count]        numbers count up from 0 when scrolled into view (CountUp); the HTML holds the final value
 *
 * Everything is skipped under prefers-reduced-motion (html never gets .motion-ok, so nothing is hidden).
 */
declare global {
  interface Window { __wffMotion?: boolean }
}

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
window.__wffMotion = true;

/** Wrap each word of the text nodes inside `el` in a span; keeps inner elements (colour spans, <br>). */
function splitWords(el: HTMLElement, cls: string): HTMLElement[] {
  const words: HTMLElement[] = [];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = (child.textContent ?? "").split(/(\s+)/);
        const frag = document.createDocumentFragment();
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.append(part); continue; }
          const s = document.createElement("span");
          s.className = cls;
          s.textContent = part;
          frag.append(s);
          words.push(s);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && !(child as Element).matches("svg, .sr-only, .home-tip, [aria-hidden='true']")) {
        walk(child);
      }
    }
  };
  walk(el);
  return words;
}

const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("is-in");
      io.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
);

if (!reduced) {
  // Headings: per-word blur-in.
  document.querySelectorAll<HTMLElement>("[data-blur-text]").forEach((el) => {
    if (el.dataset.split) return;
    el.dataset.split = "1";
    const words = splitWords(el, "bt-w");
    const step = Number(el.dataset.blurStep ?? 45);
    words.forEach((w, i) => { w.style.transitionDelay = `${i * step}ms`; });
    el.classList.add("bt");
    io.observe(el);
  });

  // Blocks and staggered children.
  document.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => io.observe(el));
  document.querySelectorAll<HTMLElement>("[data-stagger]").forEach((el) => {
    const step = Number(el.dataset.stagger || 70);
    const base = Number(el.dataset.staggerBase || 0);
    Array.from(el.children).forEach((c, i) => {
      (c as HTMLElement).style.setProperty("--rv-d", `${base + i * step}ms`);
    });
    io.observe(el);
  });

  // CountUp: ease-out from 0 to the value in the markup, once, when the number scrolls into view.
  const countIo = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      countIo.unobserve(e.target);
      const el = e.target as HTMLElement;
      const to = Number(el.dataset.count);
      const dur = 1100;
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / dur);
        el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 4))));
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }, { threshold: 0.6 });
  document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
    if (!Number.isFinite(Number(el.dataset.count))) return;
    el.style.minWidth = `${String(el.dataset.count).length}ch`;
    el.textContent = "0";
    countIo.observe(el);
  });

  // Scroll-linked words: brighten as the block passes from 85% to 35% of the viewport height.
  document.querySelectorAll<HTMLElement>("[data-scroll-words]").forEach((el) => {
    const words = splitWords(el, "sw-w");
    el.classList.add("sw");
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (vh * 0.5 + r.height * 0.6)));
      const lit = Math.round(p * words.length);
      words.forEach((w, i) => w.classList.toggle("is-lit", i < lit));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting) window.addEventListener("scroll", onScroll, { passive: true });
      else window.removeEventListener("scroll", onScroll);
      update();
    }).observe(el);
  });
}

// While the page scrolls, hover effects stay off (html[data-scrolling], see global.css). Otherwise every card and
// row that slides under a still pointer lights up in turn, which reads as colours flashing past (owner, 13 Dec 2026).
let scrollTimer = 0;
window.addEventListener(
  "scroll",
  () => {
    if (!("scrolling" in root.dataset)) root.dataset.scrolling = "";
    clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => delete root.dataset.scrolling, 180);
  },
  { passive: true },
);

// Spotlight cards (fine pointers only; harmless with reduced motion since nothing moves on its own).
if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
  document.querySelectorAll<HTMLElement>("main .card, [data-spotlight]").forEach((card) => {
    card.classList.add("spot");
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });
}

export {};
