import ClosingCta from "@/components/landing/ClosingCta";
import Compare from "@/components/landing/Compare";
import Demo from "@/components/landing/Demo";
import Footer from "@/components/landing/Footer";
import Header from "@/components/landing/Header";
import Hero from "@/components/landing/Hero";
import HowItWorks from "@/components/landing/HowItWorks";
import Lecturers from "@/components/landing/Lecturers";
import Marquee from "@/components/landing/Marquee";
import MotionProvider from "@/components/landing/motion/MotionProvider";
import Problem from "@/components/landing/Problem";
import Progress from "@/components/landing/Progress";
import Team from "@/components/landing/Team";
import VideoSection from "@/components/landing/VideoSection";
import Voices from "@/components/landing/Voices";

// Landing page only. Nothing here is a working product feature: docs/status.md is the
// source of truth, and every illustration must carry a SampleTag.
const BAND = "border-y border-line bg-surface";

export default function Home() {
  return (
    <MotionProvider>
      <Header />
      <main className="flex-1">
        <Hero />
        <Marquee />
        <div className={BAND}>
          <Problem />
        </div>
        <Voices />
        <div className={BAND}>
          <HowItWorks />
        </div>
        <VideoSection />
        <div className={BAND}>
          <Demo />
        </div>
        <Lecturers />
        <Compare />
        <div className={BAND}>
          <Progress />
        </div>
        <ClosingCta />
        <Team />
      </main>
      <Footer />
    </MotionProvider>
  );
}
