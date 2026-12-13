import _ from 'lodash'
import sanitize from 'sanitize-html'

// Feature properties which are sanitized, ie the ones used to configure the tooltip or the popup of a feature, eg properties.tooltip.html
export const SANITIZED_FEATURE_PROPERTIES = ['tooltip', 'popup']

// Same allowed content as KDK documents, except that any element can be styled as popups and tooltips usually are
export const featureSanitizerOptions = {
  allowedTags: sanitize.defaults.allowedTags.concat(['img', 'strike']),
  allowedAttributes: _.assign({}, sanitize.defaults.allowedAttributes, { '*': ['class', 'style'] }),
  allowedSchemesByTag: { img: ['http', 'https', 'ftp', 'data'] }
}

// Sanitize the HTML content of a tooltip or a popup, the given options are merged with the default ones
export function sanitizeFeatureHtml (html, sanitizerOptions = {}) {
  if (!_.isString(html)) return html
  return sanitize(html, _.assign({}, featureSanitizerOptions, sanitizerOptions))
}

// Sanitize the HTML content of the settings of a tooltip or a popup given by a feature.
// Other settings are kept as is, eg a template is ignored by KDK which only uses the layer one.
// Other values, eg false to disable the tooltip or the popup, are kept as is.
export function sanitizeFeatureProperties (settings, sanitizerOptions = {}) {
  if (!_.isPlainObject(settings) || !_.has(settings, 'html')) return settings
  return _.assign({}, settings, { html: sanitizeFeatureHtml(settings.html, sanitizerOptions) })
}

// Sanitize the tooltip and popup settings of a feature, eg before storing features coming from an untrusted source.
// Other properties are data, they are left as is and escaped when displayed.
// Returns a new feature, the given one is not modified.
export function sanitizeFeature (feature, sanitizerOptions = {}) {
  const properties = _.get(feature, 'properties')
  if (!_.isPlainObject(properties)) return feature
  const sanitizedSettings = _.mapValues(_.pick(properties, SANITIZED_FEATURE_PROPERTIES),
    settings => sanitizeFeatureProperties(settings, sanitizerOptions))
  return _.assign({}, feature, { properties: _.assign({}, properties, sanitizedSettings) })
}
