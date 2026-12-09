import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'
import { StructuredData } from '../components/StructuredData'

/**
 * The questions people actually arrive with.
 *
 * Each answer here has to be true of the code, not of a template: the daily file, the
 * verification statuses, the display currency and the fact that nothing is live. A FAQ
 * that repeats marketing claims is worse than no FAQ, because a search engine will put
 * the claim in front of someone who then finds the opposite on the page.
 */

const QUESTIONS: Array<{ question: string; answer: string }> = [
  {
    question: 'Is this exchange rate live?',
    answer:
      'No, and it does not claim to be. Each rate belongs to one calendar day and comes from a published daily reference file. The page shows that date beside the figure, and the pair chart is built from the same daily files. A number described as live in currency conversion is usually a mid-market figure refreshed every few seconds, which is a different promise and a different number.',
  },
  {
    question: 'How often are fuel prices updated?',
    answer:
      'A scheduled sweep runs every fifteen minutes and asks each source for its current price. Most national prices change weekly or monthly, so the same figure is read for days at a time. Opening a page can also start a sweep, and the country page keeps itself current while it is open. Every figure carries the date it took effect and the time it was last checked.',
  },
  {
    question: 'What do the fuel statuses mean?',
    answer:
      'Official means a government or regulator published the figure and it was taken from that record. Corroborated means two independent sources agree. Single means one source stands behind it and nobody has confirmed it, which is most countries today. Disputed means two sources disagree and both figures are shown, never averaged. Stale means it has not been confirmed recently enough to trust as current.',
  },
  {
    question: 'Why do you show two prices when sources disagree?',
    answer:
      'Because averaging a regulator notification and a private estimate produces a number neither of them published, and no reader could check it. The page shows each figure as published, labels which one is an official record, and leaves the judgement to the reader.',
  },
  {
    question: 'Where do the rates and prices come from?',
    answer:
      'Exchange rates come from a published daily reference file; fuel prices come from national regulators where one publishes a machine-readable figure, and from named independent sources otherwise. The method page lists every source, its licence and what it is not. Each fuel figure keeps the source it came from in the API response.',
  },
  {
    question: 'Can I use the figures commercially?',
    answer:
      'The site itself grants nothing it does not hold: each source has its own licence, listed on the method page. The API answers free of charge and asks for a credit. Read the source licence before republishing a figure, because a government notification and an aggregator with a CC BY licence are not the same permission.',
  },
  {
    question: 'Why is a price in a currency and a unit I do not use?',
    answer:
      'A national price is kept exactly as its publisher states it, in its own currency and its own unit, because converting it changes what the source said. Some countries price gas by the kilogram and the United States by the gallon. The second figure on each card is your own currency, chosen with the control in the header, and the conversion rate is shown on the method page.',
  },
  {
    question: 'Do I need an account?',
    answer:
      'No. There is no sign-in and no cookie banner. Your pair, pinned codes and display currency are stored in this browser and never uploaded; clearing site data removes them. The one thing we do measure is an anonymous aggregate page count in Google Analytics 4, described on the privacy page.',
  },
]

export function FaqPage() {
  useDocumentTitle(
    pageTitle('Questions About the Rates and the Fuel Prices'),
    'Honest answers about how current the figures are, what the fuel statuses mean, why two prices appear when sources disagree, and where the data comes from.',
  )

  return (
    <article className="prose">
      <StructuredData
        data={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: QUESTIONS.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: { '@type': 'Answer', text: item.answer },
          })),
        }}
      />

      <section className="page-head">
        <h1>Questions</h1>
        <p className="page-lede">
          The things a reader asks before trusting a number: how old it is, who stands behind it, and what happens when
          two sources disagree.
        </p>
      </section>

      <section className="section faq-list" aria-label="Questions and answers">
        {QUESTIONS.map((item) => (
          <div key={item.question} className="faq-item">
            <h2 className="faq-question">{item.question}</h2>
            <p className="faq-answer">{item.answer}</p>
          </div>
        ))}
      </section>
    </article>
  )
}
