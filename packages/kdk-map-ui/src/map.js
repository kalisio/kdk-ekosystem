import { assert, is } from '@kalisio/common-core/predicates'
import { Store } from '@kalisio/kdk-core-ui'

function checkLayerIndex (index, max) {
  assert.that(
    index,
    value => Number.isInteger(value) && value >= 0 && value <= max,
    `Invalid layer index: ${index}`
  )
}

export class Map {
  constructor (id) {
    this.id = id
    this.path = Map.getPath(id)
  }

  static getPath (id) {
    return `maps.${id}`
  }

  get state () {
    return Store.get(this.path)
  }

  get (path) {
    return Store.get(`${this.path}.${path}`)
  }

  set (path, value) {
    Store.set(`${this.path}.${path}`, value)
  }

  // Layers

  get layers () {
    return this.get('layers') ?? []
  }

  get visibleLayerEntries () {
    return this.layers.filter(layer => layer.visible)
  }

  getLayerEntry (id) {
    return this.layers.find(layer => layer.id === id)
  }

  addLayer (id, {
    visible = true,
    variant = null,
    index = this.layers.length
  } = {}) {
    assert.all([
      { value: id, validator: is.safePropertyName, message: 'id must be a valid layer identifier' },
      { value: id, validator: id => !this.getLayerEntry(id), message: `Layer already exists: ${id}` },
      { value: visible, validator: is.boolean, message: 'visible must be a boolean' }
    ])

    const layers = [...this.layers]
    checkLayerIndex(index, layers.length)
    layers.splice(index, 0, { id, visible, variant })
    this.set('layers', layers)
  }

  removeLayer (id) {
    const layers = [...this.layers]
    const index = layers.findIndex(layer => layer.id === id)
    if (index === -1) return null

    const [layer] = layers.splice(index, 1)
    this.set('layers', layers)
    return layer
  }

  moveLayer (id, index) {
    const layers = [...this.layers]
    const currentIndex = layers.findIndex(layer => layer.id === id)
    if (currentIndex === -1) return

    checkLayerIndex(index, layers.length - 1)
    if (currentIndex === index) return

    const [layer] = layers.splice(currentIndex, 1)
    layers.splice(index, 0, layer)
    this.set('layers', layers)
  }

  updateLayer (id, changes) {
    assert.all([
      { value: id, validator: id => !!this.getLayerEntry(id), message: `Unknown layer: ${id}` },
      { value: changes, validator: is.plainObject, message: 'changes must be an object' }
    ])

    this.set('layers', this.layers.map(layer =>
      layer.id === id ? { ...layer, ...changes, id: layer.id } : layer
    ))
  }

  setLayerVisible (id, visible) {
    assert.that(visible, is.boolean, 'visible must be a boolean')
    this.updateLayer(id, { visible })
  }

  setLayerVariant (id, variant) {
    this.updateLayer(id, { variant })
  }

  // Time

  get time () {
    return this.get('time')
  }

  setTime (time) {
    this.set('time', time)
  }

  // Selection

  get selection () {
    return this.get('selection') ?? []
  }

  setSelection (selection) {
    this.set('selection', selection)
  }

  // Viewports

  get viewports () {
    return this.get('viewports') ?? {}
  }

  getViewport (id) {
    assert.that(id, is.safePropertyName, 'id must be a valid viewport identifier')
    return this.viewports[id]
  }

  setViewport (id, viewport) {
    assert.that(id, is.safePropertyName, 'id must be a valid viewport identifier')
    Store.patch(`${this.path}.viewports`, {
      [id]: viewport
    })
  }
}
