import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import { resetClock, setServerTime } from '../lib/clock'
import { resetCaches } from '../lib/store'
import { TEST_NOW } from './fixtures'

/**
 * The suite runs on one fixed date, supplied through the app's own clock.
 *
 * The page now asks which calendar day a rate belongs to and names its daily
 * files for that day, so a suite running on the machine's real clock would
 * change its answers at midnight and on any machine in another timezone.
 * 2026-11-23 is the day the fixtures were written for.
 */
beforeEach(() => {
  resetClock()
  setServerTime(new Date(TEST_NOW).toISOString(), Date.now())
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  resetCaches()
  resetClock()
})

// jsdom has no dialog implementation and no layout. Both fallbacks already
// exist in the components; these stubs keep the test run quiet.
if (typeof HTMLDialogElement !== 'undefined') {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open')
      this.dispatchEvent(new Event('close'))
    }
  }
}

window.scrollTo = () => undefined
