import { Laptop, Layers } from 'lucide-react';
import { OAUTH_RESOURCES } from '@/lib/oauth/config';
import { DEVICE_NAME } from '@/services/auth/signIns';
import { Section, Snippet } from './parts';
import { desktopSnippet, resourceTokenSnippet, severalServersSnippet } from './snippets';

/** What a program on a person's computer does differently from a website. */
export function DesktopSection() {
  return (
    <Section icon={Laptop} title="A program on a computer">
      <p>
        Open the sign-in in the person&apos;s browser and receive the answer on a small local
        server. Register the address without a port (<code>http://127.0.0.1/signed-in</code>),
        listen on any free port, and send the address with that port. Scheme, host, path and query
        must be the same; only the port may differ. The same holds for <code>http://[::1]</code>.{' '}
        <code>localhost</code> is matched exactly, port included.
      </p>
      <Snippet label="Send the person to">{desktopSnippet}</Snippet>
      <p>
        <code>device_name</code> is what the person calls this computer, at most{' '}
        {DEVICE_NAME.maxLength} characters. Settings lists every computer your program is signed in
        on under that name, with when it was last used, and the person can rename or remove each
        one. Without it the list says &ldquo;{DEVICE_NAME.fallback}&rdquo;.
      </p>
    </Section>
  );
}

/** RFC 8707 with a repeated `resource`: one consent, one token per server. */
export function SeveralServersSection() {
  return (
    <Section icon={Layers} title="Several servers, one sign-in">
      <p>
        An access token made for one server is refused by every other. To use more than one, repeat{' '}
        <code>resource</code> when you open the sign-in. The person sees what you ask for under the
        name of each product and answers once.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {Object.values(OAUTH_RESOURCES).map(r => (
          <li key={r.uri}>
            {r.name}: <code>{r.uri}</code>
          </li>
        ))}
      </ul>
      <Snippet label="Ask for both">{severalServersSnippet}</Snippet>
      <p>
        Every token call then names the one server it wants a token for, and gets a token with only
        that server&apos;s permissions. The refresh token covers them all, so refresh once for each,
        one after the other, always with the newest refresh token.
      </p>
      <Snippet label="A token for one of them">{resourceTokenSnippet}</Snippet>
      <p className="text-sm">
        A call that names none, or one the person was not asked about, answers{' '}
        <code>invalid_target</code> and says which to name. Nothing is used up: call again with the
        right one. With a single <code>resource</code> you may leave it out. Name the permissions
        you need in <code>scope</code>; a sign-in that names none gets only each server&apos;s basic
        set.
      </p>
    </Section>
  );
}
