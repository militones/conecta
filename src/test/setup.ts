import '@testing-library/jest-dom/vitest'

// jsdom não implementa rolagem.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}
