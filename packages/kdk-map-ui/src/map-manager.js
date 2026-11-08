import { Store } from '@kalisio/kdk-core-ui'
import { Map as KMap } from './map.js'

export class MapManager {
  constructor () {
    this.maps = new Map()
  }

  createMap (id, state = {}) {
    if (this.hasMap(id)) {
      throw new Error(`Map already exists: ${id}`)
    }

    Store.set(`maps.${id}`, {
      layers: [],
      time: null,
      selection: [],
      viewports: {},
      ...state
    })

    return this.getMap(id)
  }

  getMap (id) {
    if (!this.hasMap(id)) return null

    if (!this.maps.has(id)) {
      this.maps.set(id, new KMap(`maps.${id}`))
    }

    return this.maps.get(id)
  }

  getMaps () {
    return Object.keys(Store.get('maps') ?? {})
      .map(id => this.getMap(id))
  }

  hasMap (id) {
    return Store.has(`maps.${id}`)
  }

  removeMap (id) {
    if (!this.hasMap(id)) return false

    Store.unset(`maps.${id}`)
    this.maps.delete(id)

    return true
  }
}

export const mapManager = new MapManager()
