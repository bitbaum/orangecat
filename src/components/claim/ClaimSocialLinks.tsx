import { socialLinkHref } from './claimFormFields';

interface SocialLink {
  platform: string;
  label?: string;
  value: string;
}

const CHIP =
  'inline-flex max-w-full items-center rounded-full border border-border-subtle bg-surface-page px-3 py-1 text-xs text-fg-secondary';

/**
 * A draft's links, as the person will see them on the claim page. A web
 * address is a real link (new tab, `noopener`); a handle or anything unsafe
 * stays a plain chip rather than a link that goes nowhere or somewhere worse.
 */
export function ClaimSocialLinks({ links }: { links: SocialLink[] }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {links.map((link, index) => {
        const text = link.label || link.platform;
        const href = socialLinkHref(link.value);
        return (
          <li key={`${link.platform}-${link.value}-${index}`} className="min-w-0 max-w-full">
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={`${CHIP} min-h-8 pointer-coarse:min-h-11 truncate underline-offset-2 hover:border-default hover:text-fg-primary hover:underline`}
              >
                {text}
              </a>
            ) : (
              <span className={`${CHIP} truncate`} title={link.value}>
                {text}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
