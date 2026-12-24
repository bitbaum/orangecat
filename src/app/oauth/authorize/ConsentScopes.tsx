/**
 * What the app will be able to do, on the consent screen.
 *
 * The risky part always comes first. When the app asks to use several products
 * in one sign-in, each permission stands under the name of the product it
 * belongs to: "give work to your bots" means something else in each, and a
 * person must see where they are giving it.
 */
import { AlertTriangle, Check } from 'lucide-react';

export interface ScopeRow {
  name: string;
  description: string;
  /** Reads private data or acts in the person's name (OAUTH_SCOPES). */
  sensitive: boolean;
}

/** A product the app asked to use, with every scope it accepts. */
export interface ConsentResource {
  name: string;
  scopes: readonly string[];
}

const quietHeading = 'text-xs font-medium uppercase tracking-wide text-fg-tertiary';

function Rows({ rows }: { rows: ScopeRow[] }) {
  return (
    <ul className="mt-2 space-y-3">
      {rows.map(s => (
        <li key={s.name} className="flex gap-3 text-sm">
          {s.sensitive ? (
            <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
          ) : (
            <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-fg-secondary" />
          )}
          <span className="text-fg-primary">{s.description}</span>
        </li>
      ))}
    </ul>
  );
}

/** Risky first under its own heading, then the rest. */
function ScopeList({ scopes }: { scopes: ScopeRow[] }) {
  const risky = scopes.filter(s => s.sensitive);
  const routine = scopes.filter(s => !s.sensitive);
  return (
    <>
      {risky.length > 0 && (
        <section className="mt-5">
          <h2 className="text-xs font-medium uppercase tracking-wide text-status-warning">
            Can act as you or see private data
          </h2>
          <Rows rows={risky} />
        </section>
      )}
      {routine.length > 0 && (
        <section className="mt-5">
          {risky.length > 0 && <h2 className={quietHeading}>And also</h2>}
          <Rows rows={routine} />
        </section>
      )}
    </>
  );
}

export function ConsentScopes({
  scopes,
  resources,
}: {
  scopes: ScopeRow[];
  resources: readonly ConsentResource[];
}) {
  if (resources.length < 2) {
    return <ScopeList scopes={scopes} />;
  }
  const byRisk = [...scopes].sort((a, b) => Number(b.sensitive) - Number(a.sensitive));
  const groups = [
    ...resources.map(r => ({
      name: `In ${r.name}`,
      rows: byRisk.filter(s => r.scopes.includes(s.name)),
    })),
    // Who the person is belongs to no product; every one of them is told.
    {
      name: 'About you',
      rows: byRisk.filter(s => !resources.some(r => r.scopes.includes(s.name))),
    },
  ].filter(group => group.rows.length > 0);
  return (
    <>
      {scopes.some(s => s.sensitive) && (
        <p className="mt-5 flex gap-3 text-sm text-fg-secondary">
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
          Marked like this: can act as you or see private data.
        </p>
      )}
      {groups.map(group => (
        <section key={group.name} className="mt-5">
          <h2 className={quietHeading}>{group.name}</h2>
          <Rows rows={group.rows} />
        </section>
      ))}
    </>
  );
}
