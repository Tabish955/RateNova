import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router-dom'
import { ApiDocsPage } from '../pages/ApiDocs'

describe('public currency API docs', () => {
  afterEach(() => vi.restoreAllMocks())

  it('documents only public currency endpoints and their public mirrors', () => {
    window.history.pushState({}, '', '/api')
    render(<BrowserRouter><ApiDocsPage /></BrowserRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Currency data, ready to use.' })).toBeInTheDocument()
    expect(screen.getByText('/api/rate?from=USD&to=PKR')).toBeInTheDocument()
    expect(screen.getByText('/api/rates?base=USD&target=PKR')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /jsDelivr/ })).toHaveAttribute('href', expect.stringContaining('cdn.jsdelivr.net'))
    expect(screen.getByRole('link', { name: /Cloudflare Pages/ })).toHaveAttribute('href', expect.stringContaining('currency-api.pages.dev'))
    expect(document.body.textContent).not.toMatch(/FUEL_SYNC_TOKEN|SUPABASE_KEY|EIA_API_KEY|GROQ_API_KEY|secret value/i)
    expect(document.title).toContain('Public Currency API Documentation')
  })

  it('offers browser print, which supports Save as PDF', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(<BrowserRouter><ApiDocsPage /></BrowserRouter>)
    screen.getAllByRole('button', { name: 'Print / Save as PDF' })[0].click()
    expect(print).toHaveBeenCalledOnce()
  })
})
