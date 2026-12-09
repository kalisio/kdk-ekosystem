import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { createRequire } from 'node:module'
import _ from 'lodash'
import config from 'config'
import { addSubscription, removeSubscription } from '@kalisio/feathers-webpush/client'
import { initialize, createApplication, hooks } from '../src/index.js'
import { permissions } from '@kalisio/kdk-core-common'
import { createMailerStub } from './utils.js'

// Resolve web-push from feathers-webpush to use the same dependency instance
const require = createRequire(import.meta.resolve('@kalisio/feathers-webpush/client'))
const webpush = require('web-push')

describe('core:push', () => {
  let app, server, port, mailerStub, webpushStub, gmailUser, user,
    mailerService, usersService, pushService

  const subscription = {
    endpoint: 'https://push.example.test/subscriptions/active',
    keys: {
      p256dh: 'active-p256dh',
      auth: 'active-auth'
    },
    browser: {
      name: 'chrome'
    }
  }

  const expiredSubscription = {
    endpoint: 'https://push.example.test/subscriptions/expired',
    keys: {
      p256dh: 'expired-p256dh',
      auth: 'expired-auth'
    },
    browser: {
      name: 'chrome'
    }
  }

  beforeAll(async () => {
    // Register default authorization rules
    permissions.defineAbilities.registerHook(permissions.defineUserAbilities)
    // Override web-push to simulate active and expired subscriptions
    webpushStub = vi.spyOn(webpush, 'sendNotification')
      .mockImplementation(async subscription => {
        if (subscription.endpoint === expiredSubscription.endpoint) {
          throw Object.assign(new Error('Subscription expired'), {
            statusCode: 410,
            endpoint: subscription.endpoint,
            headers: {},
            body: ''
          })
        }
        return {
          statusCode: 201,
          headers: {},
          body: ''
        }
      })
    // Override mailer to use a stub
    mailerStub = createMailerStub({
      auth: { user: config.mailer.auth.user },
      templateDir: config.mailer.templateDir
    })
    app = createApplication({
      mailer: mailerStub
    })
    // Register authorization/log hooks
    app.hooks({
      before: { all: [hooks.authorise] },
      error: { all: hooks.log }
    })
    port = 3100 + Math.floor(Math.random() * 100)
    await app.db.connect()
    await app.db.instance.dropDatabase()
  })

  it('is ES module compatible', () => {
    expect(typeof initialize).toBe('function')
  })

  it('registers the services', async () => {
    await app.configure(initialize)
    usersService = app.getService('users')
    expect(usersService).toBeDefined()
    usersService.hooks({
      before: {
        remove: [hooks.unregisterDevices]
      },
      after: {
        patch: [hooks.sendNewSubscriptionEmail]
      }
    })
    mailerService = app.getService('mailer')
    expect(mailerService).toBeDefined()
    pushService = app.getService('push')
    expect(pushService).toBeDefined()
    // Now app is configured launch the server
    server = await app.listen(port)
    await new Promise(resolve => server.once('listening', () => resolve()))
  }, 10000)

  it('setup access to gmail', () => {
    const gmailApiConfig = app.get('gmailApi')
    gmailUser = gmailApiConfig.user
    expect(gmailUser).toMatch(/^[^@]+@[^@]+$/)
  })

  it('create a user', async () => {
    user = await usersService.create({
      email: gmailUser,
      password: 'Pass;word1',
      name: 'user'
    }, { noVerificationEmail: true })
    expect(user.email).toBe(gmailUser)
  }, 5000)

  it('a user should be able to register its subscriptions', async () => {
    const previousUser = _.cloneDeep(user)
    await addSubscription(user, subscription, 'subscriptions')
    // Subscriptions change detection requires the previous user to be set
    await usersService.patch(
      user._id,
      { subscriptions: user.subscriptions },
      { user: previousUser }
    )
    expect(user.subscriptions).toHaveLength(1)
    expect(user.subscriptions[0].endpoint).toBe(subscription.endpoint)
    expect(user.subscriptions[0].keys.p256dh).toBe(subscription.keys.p256dh)
    expect(user.subscriptions[0].keys.auth).toBe(subscription.keys.auth)
    expect(user.subscriptions[0].browser.name).toBe(subscription.browser.name)
  }, 10000)

  it('check new subscription emails', () => {
    mailerStub.checkEmail(
      user.subscriptions[0],
      mailerService.options.auth.user,
      'Security alert - new browser detected',
      [
        new RegExp(user.profile.name, 'g'),
        new RegExp(subscription.browser.name, 'g')
      ]
    )
    expect(mailerStub.getPendingEmailCount()).toBe(1)
    mailerStub.checkEmail(
      user.subscriptions[0],
      mailerService.options.auth.user,
      'Security alert - new browser detected',
      [
        new RegExp(user.profile.name, 'g'),
        new RegExp(subscription.browser.name, 'g')
      ]
    )
    expect(mailerStub.getPendingEmailCount()).toBe(0)
  }, 15000)

  it('publishes a notification on the user\'s browser', async () => {
    webpushStub.mockClear()
    const notification = { title: 'title' }
    const operation = await pushService.create({
      notification,
      subscriptionService: 'api/users',
      subscriptionProperty: 'subscriptions',
      subscriptionFilter: { _id: user._id }
    })
    expect(operation).toBeDefined()
    expect(operation.succeeded).toHaveLength(1)
    expect(operation.succeeded[0].statusCode).toBe(201)
    expect(operation.failed).toHaveLength(0)
    expect(webpushStub).toHaveBeenCalledTimes(1)
    expect(webpushStub).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: subscription.endpoint
      }),
      JSON.stringify(notification)
    )
  }, 10000)

  it('delete expired subscriptions', async () => {
    webpushStub.mockClear()
    // Add expired subscription
    await addSubscription(user, expiredSubscription, 'subscriptions')
    await usersService.patch(user._id, {
      subscriptions: user.subscriptions
    })
    expect(user.subscriptions).toHaveLength(2)
    // Send push notification
    const operation = await pushService.create({
      notification: { title: 'title' },
      subscriptionService: 'api/users',
      subscriptionProperty: 'subscriptions',
      subscriptionFilter: { _id: user._id }
    })
    expect(operation).toBeDefined()
    expect(operation.succeeded).toHaveLength(1)
    expect(operation.succeeded[0].statusCode).toBe(201)
    expect(operation.failed).toHaveLength(1)
    expect(operation.failed[0].statusCode).toBe(410)
    expect(operation.failed[0].endpoint).toBe(expiredSubscription.endpoint)
    expect(webpushStub).toHaveBeenCalledTimes(2)
    // Retrieve the updated user
    const users = await usersService.find({
      query: { email: gmailUser }
    })
    expect(users.data.length).toBeGreaterThan(0)
    user = users.data[0]
    // Check that only the active subscription remains
    expect(user.subscriptions).toHaveLength(1)
    expect(user.subscriptions[0].endpoint).toBe(subscription.endpoint)
  }, 10000)

  it('a user should be able to delete its subscription', async () => {
    await Promise.all(user.subscriptions.map(subscription =>
      removeSubscription(user, subscription, 'subscriptions')
    ))
    expect(user.subscriptions).toHaveLength(0)
  }, 10000)

  afterAll(async () => {
    try {
      if (server) await server.close()
      if (app?.db?.instance) await app.db.instance.dropDatabase()
      if (app?.db) await app.db.disconnect()
    } finally {
      webpushStub?.mockRestore()
    }
  })
})
