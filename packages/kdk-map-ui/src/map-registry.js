import { assert, is } from '@kalisio/common-core/predicates'
import { Registry } from '@kalisio/common-core/structures'
import { getLogger } from '@kalisio/common-core/runtime'
import { Store } from '@kalisio/kdk-core-ui'
import { Map as KMap } from './map.js'

const logger = getLogger(['kdk-map-ui', 'map-registry'])
const instances = new Registry('maps')

const isValidMapId = id =>
  is.safePropertyName(id) &&
  /^[\w-]+$/.test(id)

export const MapRegistry = {
  create (id, state = {}) {
    assert.all([
      { value: id, validator: isValidMapId, message: 'id must be a valid map identifier' },
      { value: id, validator: id => !this.has(id), message: `Map '${id}' already exists` }
    ])
    Store.set(`maps.${id}`, {
      layers: [],
      time: null,
      selection: [],
      viewports: {},
      ...state
    })
    return this.get(id)
  },

  get (id) {
    assert.that(id, isValidMapId, 'id must be a valid map identifier')
    if (!this.has(id)) return null
    if (!instances.has(id)) {
      instances.register(id, new KMap(id))
    }
    return instances.get(id)
  },

  list () {
    return Object.keys(Store.get('maps') ?? {})
      .map(id => this.get(id))
  },

  has (id) {
    assert.that(id, isValidMapId, 'id must be a valid map identifier')
    return Store.has(`maps.${id}`)
  },

  remove (id) {
    assert.that(id, isValidMapId, 'id must be a valid map identifier')
    if (!this.has(id)) {
      logger.warn(`Cannot remove map '${id}': map does not exist`)
      return false
    }
    Store.unset(`maps.${id}`)
    if (instances.has(id)) instances.unregister(id)
    return true
  }
}
