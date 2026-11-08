import { Store } from '@kalisio/kdk-core-ui'

export class Map {
  constructor (path) {
    this.path = path
  }

  get id () {
    return this.path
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

  get visibleLayers () {
    return this.layers.filter(layer => layer.visible)
  }

  getLayer (id) {
    return this.layers.find(layer => layer.id === id)
  }

  addLayer (id, { visible = true, variant = null, index = this.layers.length } = {}) {
    if (this.getLayer(id)) {
      throw new Error(`Layer already exists: ${id}`)
    }

    const layers = [...this.layers]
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

    const [layer] = layers.splice(currentIndex, 1)
    layers.splice(index, 0, layer)
    this.set('layers', layers)
  }

  updateLayer (id, changes) {
    if (!this.getLayer(id)) {
      throw new Error(`Unknown layer: ${id}`)
    }

    const { id: ignored, ...updates } = changes

    this.set('layers', this.layers.map(layer =>
      layer.id === id ? { ...layer, ...updates } : layer
    ))
  }

  setLayerVisible (id, visible) {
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
    return this.viewports[id]
  }

  setViewport (id, viewport) {
    this.set('viewports', {
      ...this.viewports,
      [id]: viewport
    })
  }
}
