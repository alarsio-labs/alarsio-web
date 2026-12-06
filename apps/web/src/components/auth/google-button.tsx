import { googleHref } from "@/lib/auth/google";

/**
 * "Continue with Google". A plain link, not next/link: it must not be prefetched, and the
 * browser has to leave the site (ADR-074).
 */
export function GoogleButton({ next }: { next: string }) {
  return (
    <>
      <a href={googleHref(next)} className="sx-btn sx-btn-line">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path fill="#4285F4" d="M23 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.18a5.28 5.28 0 0 1-2.29 3.47v2.88h3.7C21.76 18.8 23 15.8 23 12.27Z" />
          <path fill="#34A853" d="M12 23.5c3.1 0 5.7-1.03 7.6-2.79l-3.7-2.88c-1.03.69-2.34 1.1-3.9 1.1-3 0-5.54-2.02-6.45-4.74H1.74v2.97A11.5 11.5 0 0 0 12 23.5Z" />
          <path fill="#FBBC05" d="M5.55 14.19a6.9 6.9 0 0 1 0-4.38V6.84H1.74a11.5 11.5 0 0 0 0 10.32l3.81-2.97Z" />
          <path fill="#EA4335" d="M12 5.07c1.69 0 3.2.58 4.4 1.72l3.28-3.28A11.04 11.04 0 0 0 12 .5 11.5 11.5 0 0 0 1.74 6.84l3.81 2.97C6.46 7.09 9 5.07 12 5.07Z" />
        </svg>
        <span className="sx-btn-label">Continue with Google</span>
      </a>
      <div className="sx-divider" role="separator">or</div>
    </>
  );
}
