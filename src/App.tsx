import { useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { HomePage } from './pages/Home'
import { RatesPage } from './pages/Rates'
import { PairPage } from './pages/Pair'
import { MethodPage } from './pages/Method'
import { FaqPage } from './pages/Faq'
import { TermsPage } from './pages/Terms'
import { SourcesPage } from './pages/Sources'
import { NotFoundPage } from './pages/NotFound'
import { PrivacyPage } from './pages/Privacy'
import { FuelPricesPage } from './pages/FuelPrices'
import { FuelCountryPage } from './pages/FuelCountry'
import { ApiDocsPage } from './pages/ApiDocs'
import { ThemeProvider } from './theme'

function ScrollToTop() {
  const location = useLocation()
  useEffect(() => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    } catch {
      // Older engines only accept the positional form; navigation still works.
    }
  }, [location.pathname])
  return null
}

export function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ScrollToTop />
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/rates" element={<RatesPage />} />
            <Route path="/api" element={<ApiDocsPage />} />
            <Route path="/fuel-prices" element={<FuelPricesPage />} />
            <Route path="/fuel-prices/:code" element={<FuelCountryPage />} />
            <Route path="/convert/:pair" element={<PairPage />} />
            <Route path="/method" element={<MethodPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/sources" element={<SourcesPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Layout>
      </ThemeProvider>
    </BrowserRouter>
  )
}

export default App
