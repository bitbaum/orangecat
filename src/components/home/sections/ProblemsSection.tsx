import { HomeChapterHead } from '@/components/home/HomeChapterHead';
import { HOME_COPY } from '@/config/home';
import { PROBLEMS_SECTION } from '@/config/problems-we-solve';
import ProblemsExplorer from './ProblemsExplorer';

/**
 * "What it solves": concrete problems, one person's first, then society's.
 * The picker (ProblemsExplorer) shows one scale at a time and one answer at a
 * time; each answer's action is read from the registry, so it names and
 * links a real feature. The page's one start action is the last screen
 * (FinalSection), so this chapter no longer ends in a band of its own.
 */
export default function ProblemsSection() {
  return (
    <section aria-labelledby="problems-heading" className="oc-home-chapter bg-surface-page">
      <div className="oc-home-shell">
        <HomeChapterHead
          id="problems-heading"
          index="03"
          kicker={HOME_COPY.problems.kicker}
          title={[PROBLEMS_SECTION.title]}
          lede={PROBLEMS_SECTION.subtitle}
        />
        <div className="oc-home-reveal">
          <ProblemsExplorer />
        </div>
      </div>
    </section>
  );
}
