import { assert, is } from '@kalisio/common-core/predicates'
import { Registry } from '@kalisio/common-core/structures'
import { getLogger } from '@kalisio/common-core/runtime'
import { Store } from '@kalisio/kdk-core-ui'
import { Layer } from './layer.js'

const logger = getLogger(['kdk-map-ui', 'layer-registry'])
const instances = new Registry('layers')

const scopes = ['user', 'static', 'system']

export const LayerRegistry = {
  create (id, definition) {
    assert.all([
      { value: id, validator: is.safePropertyName, message: 'id must be a valid layer identifier' },
      { value: id, validator: id => !this.has(id), message: `Layer '${id}' already exists` },
      { value: definition, validator: is.plainObject, message: 'definition must be an object' },
      { value: definition?.scope, validator: scope => scopes.includes(scope), message: 'scope must be user, static or system' }
    ])
    Store.set(Layer.getPath(id), definition)
    return this.get(id)
  },

  get (id) {
    assert.that(id, is.safePropertyName, 'id must be a valid layer identifier')
    if (!this.has(id)) return null
    if (!instances.has(id)) {
      instances.register(id, new Layer(id))
    }
    return instances.get(id)
  },

  list () {
    return Object.keys(Store.get('layers') ?? {})
      .map(id => this.get(id))
  },

  has (id) {
    assert.that(id, is.safePropertyName, 'id must be a valid layer identifier')
    return Store.has(Layer.getPath(id))
  },

  remove (id) {
    assert.that(id, is.safePropertyName, 'id must be a valid layer identifier')
    if (!this.has(id)) {
      logger.warn(`Cannot remove layer '${id}': layer does not exist`)
      return false
    }
    Store.unset(Layer.getPath(id))
    if (instances.has(id)) instances.unregister(id)
    return true
  }
}
