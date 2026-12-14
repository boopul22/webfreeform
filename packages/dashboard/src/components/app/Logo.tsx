import { useId } from "react";
import { Link } from "react-router";

const PLANE = "M621 264 L330 379 L385 428 L404 505 L458 455 L521 476 Z";

/** The WebfreeForm mark: white envelope, lime paper plane (same drawing as public/brand/webfreeform-mark.svg). */
export function Mark({ className = "h-5 w-auto" }: { className?: string }) {
  const id = `wff-m-${useId().replace(/:/g, "")}`;
  return (
    <svg className={className} viewBox="104 192 526 318" aria-hidden="true" focusable="false">
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="800">
          <rect width="800" height="800" fill="#fff" />
          <path d="M134 204 320 316 514 204" fill="none" stroke="#000" strokeWidth="17" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M170 377H270M170 430H270" stroke="#000" strokeWidth="26" strokeLinecap="round" />
          <path d={PLANE} stroke="#000" strokeWidth="34" strokeLinejoin="round" />
        </mask>
      </defs>
      <rect x="108" y="196" width="437" height="304" rx="50" fill="#fff" mask={`url(#${id})`} />
      <path d={PLANE} fill="#e4f222" stroke="#e4f222" strokeWidth="8" strokeLinejoin="round" />
      <path d="M594 291 409 424 410 494Z" fill="#2e7f10" />
    </svg>
  );
}

/** White wordmark with the envelope-and-plane mark. */
export function Logo({ to = "/", compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2 rounded-[6px] text-[15px] font-[590] tracking-[-0.012em] text-paper focus-visible:outline-2 focus-visible:outline-soft-lime"
      aria-label="WebfreeForm dashboard home"
    >
      <Mark className="h-[18px] w-auto shrink-0" />
      {!compact && <span>WebfreeForm</span>}
    </Link>
  );
}
