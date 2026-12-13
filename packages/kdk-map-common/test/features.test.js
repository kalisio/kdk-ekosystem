import { describe, it, expect } from 'vitest'
import { sanitizeFeature, sanitizeFeatureHtml, sanitizeFeatureProperties } from '../src/features.js'

const maliciousHtml = '<img src="x" onerror="alert(1)"><script>alert(2)</script><b class="title" style="color:red">name</b>'
const sanitizedHtml = '<img src="x" /><b class="title" style="color:red">name</b>'

describe('map:features', () => {
  it('sanitizes HTML content while keeping styles', () => {
    expect(sanitizeFeatureHtml(maliciousHtml)).toBe(sanitizedHtml)
    expect(sanitizeFeatureHtml('<a href="javascript:alert(1)">link</a>')).toBe('<a>link</a>')
    expect(sanitizeFeatureHtml(12)).toBe(12)
  })

  it('merges given sanitizer options with default ones', () => {
    expect(sanitizeFeatureHtml(maliciousHtml, { allowedTags: ['b'] })).toBe('<b class="title" style="color:red">name</b>')
  })

  it('sanitizes the HTML content of tooltip and popup settings', () => {
    // Templates are kept as KDK ignores the ones given by features
    const settings = { html: maliciousHtml, template: '<%= alert(1) %>', options: { permanent: true } }
    expect(sanitizeFeatureProperties(settings)).toEqual({ html: sanitizedHtml, template: '<%= alert(1) %>', options: { permanent: true } })
    expect(settings.html).toBe(maliciousHtml)
    expect(sanitizeFeatureProperties(false)).toBe(false)
    expect(sanitizeFeatureProperties(null)).toBeNull()
  })

  it('sanitizes the tooltip and popup of a feature without modifying it', () => {
    const feature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [2.35, 48.85] },
      properties: {
        name: '<b>name</b>',
        tooltip: { html: maliciousHtml, options: { permanent: true } },
        popup: { template: '<%= alert(1) %>', pick: ['name'] }
      }
    }
    const sanitizedFeature = sanitizeFeature(feature)
    expect(sanitizedFeature).toEqual({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [2.35, 48.85] },
      properties: {
        // Data is left as is
        name: '<b>name</b>',
        tooltip: { html: sanitizedHtml, options: { permanent: true } },
        popup: { template: '<%= alert(1) %>', pick: ['name'] }
      }
    })
    expect(feature.properties.tooltip.html).toBe(maliciousHtml)
  })

  it('keeps features without tooltip or popup as is', () => {
    const feature = { type: 'Feature', geometry: null, properties: { name: 'name', tooltip: false } }
    expect(sanitizeFeature(feature)).toEqual(feature)
    expect(sanitizeFeature({ type: 'Feature', geometry: null })).toEqual({ type: 'Feature', geometry: null })
  })
})
