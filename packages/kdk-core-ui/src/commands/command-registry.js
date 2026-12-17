import { assert, is } from '@kalisio/common-core/predicates'
import { Registry } from '@kalisio/common-core/primitives'
import { getEventBus } from '@kalisio/common-core/runtime'
import { Command } from './command.js'

class CommandRegistry extends Registry {
  register (id, command) {
    assert.all([
      { value: id, validator: is.nonEmptyString, message: 'id must be a non empty string' },
      { value: command, validator: v => is.instanceOf(v, Command), message: 'command must be a Command instance' }
    ])
    return super.register(id, command)
  }

  canExecute (id, params = {}, context = {}) {
    assert.that(id, is.nonEmptyString, 'id must be a non empty string')
    if (!this.has(id)) return false
    return this.get(id).canExecute(params, context)
  }

  async execute (id, params = {}, context = {}) {
    assert.that(id, is.nonEmptyString, 'id must be a non empty string')
    assert.that(id, v => this.has(v), `Unknown command '${id}'`)
    // UIs follow the command state through the bus, so a missing bus is a configuration error
    const bus = getEventBus()
    const command = this.get(id)
    const event = { id, params, context }
    // Check availability
    if (!command.canExecute(params, context)) {
      const error = new Error(`Command '${id}' is unavailable`)
      bus.emit('command:unavailable', { ...event, error })
      throw error
    }
    // Execute the command
    bus.emit('command:executing', event)
    let result
    try {
      result = await command.execute(params, context)
    } catch (error) {
      bus.emit('command:failed', { ...event, error })
      throw error
    }
    bus.emit('command:executed', { ...event, result })
    return result
  }
}

export const commands = new CommandRegistry()
