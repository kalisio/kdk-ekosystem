import _ from 'lodash'
import moment from 'moment'
import bbox from '@turf/bbox'
import makeDebug from 'debug'
import feathers from '@feathersjs/feathers'
import mongodbFuzzySearch from 'feathers-mongodb-fuzzy-search'
import { hooks as coreHooks, unmarshallTime } from '@kalisio/kdk-core-api'
import { iff, getItems, replaceItems } from 'feathers-hooks-common'
import {
  SANITIZED_FEATURE_PROPERTIES, sanitizeFeature, sanitizeFeatureProperties, sanitizeFeatureHtml
} from '@kalisio/kdk-map-common'

const { defaultEventMap } = feathers
const debug = makeDebug('kdk:map:features:hooks')

function getTimeRange (features) {
  let startTime, endTime
  features.forEach(feature => {
    if (feature.time) {
      const time = moment.utc(feature.time)
      if (!startTime || time.isBefore(startTime)) startTime = time
      if (!endTime || time.isAfter(endTime)) endTime = time
    }
  })
  return { startTime, endTime }
}

function getBBox (features) {
  return bbox({ type: 'FeatureCollection', features })
}

function getLayers (features) {
  return _.union(features.filter(feature => feature.layer).map(feature => feature.layer))
}

// Keys of patched data targeting the tooltip or popup settings of features or their HTML content, eg 'properties.tooltip' or 'properties.popup.html'
const POPUP_PATCH_KEY_REGEXP = new RegExp(`^properties\\.(${SANITIZED_FEATURE_PROPERTIES.join('|')})(\\.html)?$`)

// Sanitize the tooltip and popup settings in the data of a feature, either a whole feature
// or patched values, eg { 'properties.popup.html': ... } or { $set: { 'properties.tooltip': ... } }
function sanitizeFeatureData (data) {
  if (!_.isPlainObject(data)) return data
  const sanitizedData = {}
  _.forOwn(sanitizeFeature(data), (value, key) => {
    if (key === '$set') {
      sanitizedData.$set = sanitizeFeatureData(value)
      return
    }
    const match = POPUP_PATCH_KEY_REGEXP.exec(key)
    if (!match) sanitizedData[key] = value
    else if (match[2]) sanitizedData[key] = sanitizeFeatureHtml(value)
    else sanitizedData[key] = sanitizeFeatureProperties(value)
  })
  return sanitizedData
}

// Features might come from untrusted sources, eg imported files, so that their tooltip and popup settings,
// which are rendered as HTML, are sanitized before being stored
export function sanitizeFeatures (hook) {
  const items = getItems(hook)
  const sanitizedItems = _.map(_.castArray(items), item => sanitizeFeatureData(item))
  replaceItems(hook, _.isArray(items) ? sanitizedItems : _.head(sanitizedItems))
  return hook
}

export function simplifyResult (hook) {
  // Force full result emission ?
  const fullResult = _.get(hook, 'params.fullResult')
  if (fullResult) return hook
  const service = hook.service
  const method = hook.method
  const result = getItems(hook)
  const simplifyResult = _.get(service, 'options.simplifyResult', ['create', 'update', 'patch', 'remove'])
  const simplifyResultLimit = _.get(service, 'options.simplifyResultLimit', 1)
  // Only keep track of object IDs so that caller can at least get them if required
  if (simplifyResult.includes(method) && Array.isArray(result) && (result.length > simplifyResultLimit)) {
    debug(`Simplifying multi result for ${method} method on service ${service.name}`)
    replaceItems(hook, result.map(item => ({ _id: item._id })))
  }
  return hook
}

export function skipEvents (hook) {
  // Force standard event emission ?
  const emitEvents = _.get(hook, 'params.emitEvents')
  if (emitEvents) return hook
  const service = hook.service
  const method = hook.method
  const event = defaultEventMap[method]
  const result = getItems(hook)
  const skipEvents = _.get(service, 'options.skipEvents', ['created', 'updated', 'patched', 'removed'])
  const simplifyEvents = _.get(service, 'options.simplifyEvents', [])
  // Even if we emit simplified events we skip standard feathers events to emit our own version
  let skip = skipEvents.includes(event) || simplifyEvents.includes(event)
  const skipEventsLimit = _.get(service, 'options.skipEventsLimit', 1)
  skip = skip && Array.isArray(result) && (result.length > skipEventsLimit)
  if (skip) debug(`Skipping standard event ${event} for multi operation on service ${service.name}`)
  return iff(hook => skip, coreHooks.skipEvents)(hook)
}

export function simplifyEvents (hook) {
  // Force standard event emission ?
  const emitEvents = _.get(hook, 'params.emitEvents')
  if (emitEvents) return hook
  const service = hook.service
  const params = hook.params
  const data = hook.data
  const query = params.query || {}
  unmarshallTime(query, 'time')
  const method = hook.method
  const event = defaultEventMap[method]
  const result = getItems(hook)
  const simplifyEvents = _.get(service, 'options.simplifyEvents', [])
  const simplifyEventsLimit = _.get(service, 'options.simplifyEventsLimit', 1)
  if (simplifyEvents.includes(event) && Array.isArray(result) && (result.length > simplifyEventsLimit)) {
    debug(`Simplifying event ${event} for multi operation on service ${service.name}`)
    // Keep track of query selector when updating/patching/removing in batch
    const payload = (event === 'created' ? {} : { data })
    // Add information about updated time range/spatial extent so that client can decide what to do
    Object.assign(payload, {
      query,
      total: result.length,
      bbox: getBBox(result),
      layers: getLayers(result)
    }, getTimeRange(result))
    service.emit(event, payload)
  }
  return hook
}

export function fuzzySearch (hook) {
  const service = hook.service
  const featureLabel = _.castArray(_.get(service, 'options.featureLabel', []))
  const fields = featureLabel.map((prop) => 'properties.' + prop)
  return featureLabel.length ? mongodbFuzzySearch({ fields })(hook) : hook
}
