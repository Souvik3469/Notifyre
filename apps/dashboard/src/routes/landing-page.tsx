import { LandingNav } from './landing/nav'
import { Hero } from './landing/hero'
import { PipelineBand } from './landing/pipeline-band'
import { Schematic } from './landing/schematic'
import { ProofBand } from './landing/proof-band'
import { Features } from './landing/features'
import { CodeSection } from './landing/code-section'
import { FinalCta, Footer } from './landing/final-cta'

export function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <LandingNav />
      <Hero />
      <PipelineBand />
      <Schematic />
      <ProofBand />
      <Features />
      <CodeSection />
      <FinalCta />
      <Footer />
    </div>
  )
}
