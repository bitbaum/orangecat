import { HomeChapterHead } from '@/components/home/HomeChapterHead';
import { BrandMarkIcon } from '@/components/shell/BrandMarkIcon';
import { CAT_DOOR, DOOR_EXAMPLES } from '@/config/cat-door';
import { HOME_COPY } from '@/config/home';
import { FirstAnswerDoor } from './FirstAnswerDoor';
import { HOME_CAT_ANCHOR } from './HeroSection';

/**
 * The Cat, and its door: the visitor's own sentence gets one real answer
 * before any account. Every other Cat door on the public site sent the
 * sentence straight to a sign-up form (2026-11-13 review, funnel#4), while
 * /feedback already answered strangers. The chapter says what a Cat is in the
 * same breath, because this is the first place the page names it.
 */
export default function FirstAnswerSection() {
  return (
    <section
      id={HOME_CAT_ANCHOR}
      aria-labelledby="first-answer-heading"
      className="oc-home-chapter bg-surface-page"
    >
      <div className="oc-home-shell grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-16">
        <HomeChapterHead
          id="first-answer-heading"
          index="01"
          kicker={HOME_COPY.cat.kicker}
          title={HOME_COPY.cat.title}
          lede={HOME_COPY.cat.lede}
        />
        <div className="oc-home-reveal oc-home-door">
          <p className="oc-home-door-head">
            <BrandMarkIcon size={20} />
            <span className="font-heading font-semibold text-fg-primary">{HOME_COPY.cat.door}</span>
            <span className="text-fg-secondary">{CAT_DOOR.prompt}</span>
          </p>
          <FirstAnswerDoor examples={DOOR_EXAMPLES} />
        </div>
      </div>
    </section>
  );
}
