import { useEffect } from 'react'

/**
 * Structured data for one page.
 *
 * The site-wide graph lives in `index.html`, where a crawler finds it without running
 * JavaScript. This covers the per-page kinds — a FAQ page's questions, for instance — that
 * only exist once a route renders. React replaces the script on every mount and unmount,
 * so navigating between pages cannot leave the previous page's markup behind.
 */
export function StructuredData({ data }: { data: Record<string, unknown> }) {
  const payload = JSON.stringify(data)

  useEffect(() => {
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.dataset.page = 'true'
    script.textContent = payload
    document.head.appendChild(script)
    return () => {
      script.remove()
    }
  }, [payload])

  return null
}
