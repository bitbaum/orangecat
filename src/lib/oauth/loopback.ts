/**
 * Return addresses on the person's own computer.
 *
 * A desktop program receives the answer on a small server it opens on the
 * loopback interface. It cannot know beforehand which port will be free, so RFC
 * 8252 §7.3 has the authorization server ignore the port for http on the two
 * loopback IP addresses. `localhost` is not one of them: it is a name, which a
 * machine can point elsewhere, so it stays an exact match like https.
 */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname);
}

// Matched on the text, not on a parsed URL: parsing turns http://127.1/ and
// http://127.0.0.1/a/../b into other addresses, and only the port may differ.
const LOOPBACK_IP_ADDRESS =
  /^(http:\/\/(?:127\.0\.0\.1|\[::1\]))(?::([1-9]\d{0,4}))?((?:[/?].*)?)$/;

function splitPort(uri: string): { host: string; rest: string } | null {
  const match = LOOPBACK_IP_ADDRESS.exec(uri);
  if (!match || Number(match[2] ?? 80) > 65535) {
    return null;
  }
  return { host: match[1], rest: match[3] };
}

/** Whether `requested` is `registered` with, at most, another port on this computer. */
export function sameLoopbackAddress(registered: string, requested: string): boolean {
  const a = splitPort(registered);
  const b = splitPort(requested);
  return !!a && !!b && a.host === b.host && a.rest === b.rest;
}
