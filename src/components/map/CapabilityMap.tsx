/**
 * The map, rendered: one chapter per intent, one row per capability. Reads
 * buildCapabilityMap() and nothing else, so a new registry type appears here
 * by declaring `plain` and an intent.
 */
import Link from '@/components/ui/Link';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { buildCapabilityMap, type Capability } from '@/config/capability-map';
import { SeeYoursLink } from './SeeYoursLink';

/**
 * One thing a person can do: its name, one line, and Start. The example and
 * the three steps open on a tap, so the page is a list you can take in and not
 * twenty-two cards of small print (13,000px on a phone before).
 */
function CapabilityRow({ capability }: { capability: Capability }) {
  const Icon = capability.icon;
  return (
    <li className="flex gap-4 py-6 sm:py-7">
      <Icon className="mt-1 h-5 w-5 shrink-0 text-fg-tertiary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h3 className="oc-ruled-title">{capability.verb}</h3>
        <p className="mb-0 mt-1.5 max-w-2xl text-base leading-relaxed text-fg-secondary">
          {capability.what}
        </p>
        <div className="mt-2 flex items-start justify-between gap-4">
          <details className="group min-w-0">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-fg-secondary underline decoration-current/40 underline-offset-4 hover:text-fg-primary [&::-webkit-details-marker]:hidden">
              How it goes
              <ChevronDown
                className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </summary>
            <p className="mb-0 text-sm text-fg-secondary">For example: {capability.example}</p>
            <ol className="mb-0 mt-3 list-none space-y-1.5 p-0 text-sm text-fg-secondary">
              {capability.steps.map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span className="w-4 shrink-0 font-mono tabular-nums text-fg-tertiary">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </details>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-2">
            {capability.mineHref && <SeeYoursLink href={capability.mineHref} />}
            <Link
              href={capability.startHref}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-strong px-4 text-sm font-semibold text-fg-primary hover:bg-surface-raised"
            >
              Start
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </li>
  );
}

export function CapabilityMap({ className }: { className?: string }) {
  return (
    <div className={className}>
      {buildCapabilityMap().map(section => (
        <section
          key={section.intent.id}
          id={`do-${section.intent.id}`}
          aria-labelledby={`do-${section.intent.id}-title`}
          className="oc-chapter scroll-mt-20"
        >
          <h2 id={`do-${section.intent.id}-title`} className="oc-chapter-title">
            {section.intent.title}
          </h2>
          <p className="oc-chapter-lede">{section.intent.how}</p>
          <ul className="oc-ruled">
            {section.capabilities.map(capability => (
              <CapabilityRow key={capability.id} capability={capability} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default CapabilityMap;
