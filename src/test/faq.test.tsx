import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FaqPage } from '../pages/Faq'

/**
 * The FAQ carries structured data, which search engines read literally. These tests hold
 * the two things that can go quietly wrong: the markup not being there at all, and it
 * staying attached after the reader navigates away.
 */
describe('the questions page', () => {
  it('renders every question as a heading with an answer under it', () => {
    render(
      <MemoryRouter>
        <FaqPage />
      </MemoryRouter>,
    )

    const questions = screen.getAllByRole('heading', { level: 2 })
    expect(questions.length).toBeGreaterThan(5)
    for (const heading of questions) {
      expect(heading.textContent?.endsWith('?')).toBe(true)
    }
  })

  it('publishes FAQPage structured data that matches the page', () => {
    render(
      <MemoryRouter>
        <FaqPage />
      </MemoryRouter>,
    )

    const script = document.head.querySelector<HTMLScriptElement>('script[data-page="true"]')
    expect(script).not.toBeNull()

    const data = JSON.parse(script!.textContent ?? '{}')
    expect(data['@type']).toBe('FAQPage')
    expect(Array.isArray(data.mainEntity)).toBe(true)

    const headings = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)
    expect(data.mainEntity).toHaveLength(headings.length)
    expect(data.mainEntity.map((item: { name: string }) => item.name)).toEqual(headings)

    for (const item of data.mainEntity as Array<{ acceptedAnswer: { text: string } }>) {
      // An answer Google will show must exist as prose, not as a placeholder.
      expect(item.acceptedAnswer.text.length).toBeGreaterThan(40)
    }
  })

  it('takes the markup with it when the page unmounts', () => {
    const view = render(
      <MemoryRouter>
        <FaqPage />
      </MemoryRouter>,
    )
    expect(document.head.querySelector('script[data-page="true"]')).not.toBeNull()

    view.unmount()
    expect(document.head.querySelector('script[data-page="true"]')).toBeNull()
  })
})
