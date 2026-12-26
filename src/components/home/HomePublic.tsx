import HeroSection from '@/components/home/sections/HeroSection';
import FirstAnswerSection from '@/components/home/sections/FirstAnswerSection';
import DirectSection from '@/components/home/sections/DirectSection';
import TogetherSection from '@/components/home/sections/TogetherSection';
import ProblemsSection from '@/components/home/sections/ProblemsSection';
import MakersSection from '@/components/home/sections/MakersSection';
import FinalSection from '@/components/home/sections/FinalSection';

/**
 * Public home page: seven screens, each saying one thing.
 *
 *   the promise        what this is and the one start action
 *   01 the Cat         a real answer to the visitor's own sentence
 *   02 the money       payer to wallet, nothing between, the fee in figures
 *   03 together        what people can do with money when there are several of them
 *   04 what it solves  the problems in a person's own words, each with its action
 *   05 made here       what people have listed, from Discover (absent when empty)
 *   the start          the same action again, with what it costs
 *
 * A stranger should be able to stop after any screen and know more than
 * before it, and the order is the order of their questions: what is it, does
 * it work, where does my money go, is it for me, is anyone here, how do I
 * begin. The studio's own products are on /ecosystem and the longer
 * explanation (steps, comparison) is on /how-it-works.
 */
export default function HomePublic() {
  return (
    <div className="min-h-screen">
      <HeroSection />
      <FirstAnswerSection />
      <DirectSection />
      <TogetherSection />
      <ProblemsSection />
      <MakersSection />
      <FinalSection />
    </div>
  );
}
