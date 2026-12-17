import { Registry } from '@kalisio/common-core/primitives'
import { getEventBus } from '@kalisio/common-core/runtime'
import { Command, commands } from '../../src/index.js'

vi.mock('@kalisio/common-core/runtime', async (importOriginal) => ({
  ...await importOriginal(),
  getEventBus: vi.fn()
}))

describe('commands', () => {
  let bus

  beforeEach(() => {
    commands.clear()
    bus = { emit: vi.fn() }
    vi.mocked(getEventBus).mockReturnValue(bus)
  })

  afterEach(() => {
    commands.clear()
    vi.resetAllMocks()
  })

  describe('registry', () => {
    it('is a shared registry', () => {
      expect(commands).toBeInstanceOf(Registry)
    })
    it('registers a Command instance and returns it', () => {
      const command = new Command()
      expect(commands.register('layer.toggle', command)).toBe(command)
      expect(commands.get('layer.toggle')).toBe(command)
    })
    it('rejects invalid commands', () => {
      for (const command of [null, undefined, {}, () => {}, 'command', 42, true]) {
        expect(() => commands.register('layer.toggle', command))
          .toThrow('command must be a Command instance')
        expect(commands.has('layer.toggle')).toBe(false)
      }
    })
    it('rejects invalid identifiers', () => {
      for (const id of ['', null, undefined, 42]) {
        expect(() => commands.register(id, new Command()))
          .toThrow('id must be a non empty string')
      }
    })
  })

  describe('canExecute', () => {
    it('returns true by default', () => {
      commands.register('layer.toggle', new Command())
      expect(commands.canExecute('layer.toggle')).toBe(true)
    })
    it('returns false for an unknown command', () => {
      expect(commands.canExecute('unknown')).toBe(false)
    })
    it('returns false for an unavailable command', () => {
      commands.register('layer.toggle', new Command({
        canExecute: () => false
      }))
      expect(commands.canExecute('layer.toggle')).toBe(false)
    })
    it('passes params and context to the command', () => {
      const canExecute = vi.fn(() => true)
      const params = { visible: true }
      const context = { layer: 'osm' }
      commands.register('layer.toggle', new Command({ canExecute }))
      expect(commands.canExecute('layer.toggle', params, context)).toBe(true)
      expect(canExecute).toHaveBeenCalledExactlyOnceWith(params, context)
    })
    it('uses empty params and context by default', () => {
      const canExecute = vi.fn(() => true)
      commands.register('layer.toggle', new Command({ canExecute }))
      commands.canExecute('layer.toggle')
      expect(canExecute).toHaveBeenCalledExactlyOnceWith({}, {})
    })
    it('rejects an invalid identifier', () => {
      expect(() => commands.canExecute(''))
        .toThrow('id must be a non empty string')
    })
  })

  describe('execute', () => {
    it('executes a command and returns its result', async () => {
      const execute = vi.fn(() => 'toggled')
      const params = { visible: true }
      const context = { layer: 'osm' }
      commands.register('layer.toggle', new Command({ execute }))
      await expect(commands.execute('layer.toggle', params, context))
        .resolves.toBe('toggled')
      expect(execute).toHaveBeenCalledExactlyOnceWith(params, context)
    })
    it('uses empty params and context by default', async () => {
      const execute = vi.fn()
      commands.register('map.zoom-in', new Command({ execute }))
      await commands.execute('map.zoom-in')
      expect(execute).toHaveBeenCalledExactlyOnceWith({}, {})
    })
    it('awaits an asynchronous command', async () => {
      commands.register('layer.load', new Command({
        execute: async () => 'loaded'
      }))
      await expect(commands.execute('layer.load')).resolves.toBe('loaded')
    })
    it('executes a replaced command', async () => {
      commands.register('map.zoom-in', new Command({
        execute: () => 'first'
      }))
      commands.replace('map.zoom-in', new Command({
        execute: () => 'second'
      }))
      await expect(commands.execute('map.zoom-in')).resolves.toBe('second')
    })
    it('rejects an unknown command', async () => {
      await expect(commands.execute('unknown'))
        .rejects.toThrow("Unknown command 'unknown'")
    })
    it('rejects an unregistered command', async () => {
      commands.register('map.zoom-in', new Command())
      commands.unregister('map.zoom-in')
      await expect(commands.execute('map.zoom-in'))
        .rejects.toThrow("Unknown command 'map.zoom-in'")
    })
    it('rejects an invalid identifier', async () => {
      await expect(commands.execute(''))
        .rejects.toThrow('id must be a non empty string')
    })
    it('does not execute an unavailable command', async () => {
      const execute = vi.fn()
      commands.register('layer.toggle', new Command({
        canExecute: () => false,
        execute
      }))
      await expect(commands.execute('layer.toggle'))
        .rejects.toThrow("Command 'layer.toggle' is unavailable")
      expect(execute).not.toHaveBeenCalled()
    })
    it('propagates synchronous errors', async () => {
      const error = new Error('no layer')
      commands.register('layer.toggle', new Command({
        execute: () => { throw error }
      }))
      await expect(commands.execute('layer.toggle')).rejects.toBe(error)
    })
    it('propagates asynchronous errors', async () => {
      const error = new Error('no layer')
      commands.register('layer.load', new Command({
        execute: async () => { throw error }
      }))
      await expect(commands.execute('layer.load')).rejects.toBe(error)
    })
    it('does not execute when the event bus has not been created', async () => {
      const error = new Error('Event bus has not been created')
      vi.mocked(getEventBus).mockImplementation(() => { throw error })
      const execute = vi.fn()
      commands.register('map.zoom-in', new Command({ execute }))
      await expect(commands.execute('map.zoom-in')).rejects.toBe(error)
      expect(execute).not.toHaveBeenCalled()
    })
  })

  describe('events', () => {
    it('emits executing and executed events in order', async () => {
      const id = 'layer.toggle'
      const params = { visible: true }
      const context = { layer: 'osm' }
      const result = 'toggled'
      commands.register(id, new Command({
        execute: () => result
      }))
      await commands.execute(id, params, context)
      expect(bus.emit).toHaveBeenCalledTimes(2)
      expect(bus.emit).toHaveBeenNthCalledWith(1, 'command:executing', {
        id, params, context
      })
      expect(bus.emit).toHaveBeenNthCalledWith(2, 'command:executed', {
        id, params, context, result
      })
    })
    it('emits executed only after the command has resolved', async () => {
      let finish
      commands.register('layer.load', new Command({
        execute: () => new Promise(resolve => { finish = resolve })
      }))
      const execution = commands.execute('layer.load')
      expect(bus.emit).toHaveBeenCalledTimes(1)
      expect(bus.emit).toHaveBeenCalledWith('command:executing', {
        id: 'layer.load', params: {}, context: {}
      })
      finish('loaded')
      await execution
      expect(bus.emit).toHaveBeenCalledTimes(2)
      expect(bus.emit).toHaveBeenLastCalledWith('command:executed', {
        id: 'layer.load', params: {}, context: {}, result: 'loaded'
      })
    })
    it('emits unavailable when a command cannot execute', async () => {
      const id = 'layer.toggle'
      const params = { visible: true }
      const context = { layer: 'osm' }
      commands.register(id, new Command({
        canExecute: () => false
      }))
      await expect(commands.execute(id, params, context))
        .rejects.toThrow("Command 'layer.toggle' is unavailable")
      expect(bus.emit).toHaveBeenCalledExactlyOnceWith('command:unavailable', {
        id, params, context, error: expect.any(Error)
      })
    })
    it('emits failed when a command throws', async () => {
      const id = 'layer.toggle'
      const params = { visible: true }
      const context = { layer: 'osm' }
      const error = new Error('no layer')
      commands.register(id, new Command({
        execute: () => { throw error }
      }))
      await expect(commands.execute(id, params, context)).rejects.toBe(error)
      expect(bus.emit).toHaveBeenCalledTimes(2)
      expect(bus.emit).toHaveBeenNthCalledWith(1, 'command:executing', {
        id, params, context
      })
      expect(bus.emit).toHaveBeenNthCalledWith(2, 'command:failed', {
        id, params, context, error
      })
    })
    it('does not emit events for an unknown command', async () => {
      await expect(commands.execute('unknown')).rejects.toThrow()
      expect(bus.emit).not.toHaveBeenCalled()
    })
    it('does not emit events when checking command availability', () => {
      commands.register('layer.toggle', new Command())
      commands.canExecute('layer.toggle')
      expect(bus.emit).not.toHaveBeenCalled()
    })
  })
})
