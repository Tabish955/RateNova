import { useEffect } from 'react'

export function useDocumentTitle(title: string, description?: string): void {
  useEffect(() => {
    document.title = title
    if (!description) return
    const meta = document.querySelector('meta[name="description"]')
    if (meta) meta.setAttribute('content', description)
  }, [title, description])
}
