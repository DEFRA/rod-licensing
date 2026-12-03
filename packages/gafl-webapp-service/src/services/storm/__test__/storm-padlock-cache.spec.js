jest.mock('cache-manager', () => ({
  createCache: jest.fn(() => ({
    get: jest.fn(async () => {}),
    set: jest.fn(async (_key, value) => value),
    disconnect: jest.fn(async () => {})
  }))
}))
jest.mock('keyv', () => jest.fn())
jest.mock('@keyv/redis', () => {
  return jest.fn().mockImplementation(() => {})
})
jest.mock('../../../constants', () => ({
  REDIS_PORT_DEFAULT: '9999'
}))

describe('storm-padlock-cache', () => {
  beforeEach(() => {
    jest.clearAllMocks()

    process.env.REDIS_HOST = 'localhost'
    process.env.REDIS_PASSWORD = 'foo123'
    process.env.REDIS_PORT = '1234'
  })

  describe('instantiation', () => {
    it('instantiates the cache', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const { createCache } = require('cache-manager')

        // eslint-disable-next-line no-new
        new StormPadlockCache()

        expect(createCache).toHaveBeenCalledWith({
          stores: expect.any(Array)
        })
        done()
      })
    })

    it('calls Keyv with the correct values during instantiation', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const Keyv = require('keyv')

        // eslint-disable-next-line no-new
        new StormPadlockCache()

        expect(Keyv).toHaveBeenCalledWith({
          store: expect.any(Object)
        })
        done()
      })
    })

    it('calls KeyvRedis with the correct values during instantiation', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const KeyvRedis = require('@keyv/redis')

        // eslint-disable-next-line no-new
        new StormPadlockCache()

        expect(KeyvRedis).toHaveBeenCalledWith({
          socket: {
            host: 'localhost',
            port: '1234',
            password: 'foo123',
            tls: {}
          }
        })
        done()
      })
    })

    it('instantiates using the default Redis port when the port env var is not provided', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const { REDIS_PORT_DEFAULT } = require('../../../constants.js')
        const KeyvRedis = require('@keyv/redis')

        delete process.env.REDIS_PORT
        // eslint-disable-next-line no-new
        new StormPadlockCache()

        expect(KeyvRedis).toHaveBeenCalledWith({
          socket: {
            host: 'localhost',
            port: REDIS_PORT_DEFAULT,
            password: 'foo123',
            tls: {}
          }
        })
        done()
      })
    })
  })

  it('gets the cache when getCachedToken() is called', done => {
    jest.isolateModules(async () => {
      const { StormPadlockCache } = require('../storm-padlock-cache.js')

      const cache = new StormPadlockCache()

      await cache.getCachedToken()

      expect(cache._cache.get).toHaveBeenCalledWith('storm_token')
      done()
    })
  })

  it('returns the cached value when getCachedToken() is called', done => {
    jest.isolateModules(async () => {
      const { StormPadlockCache } = require('../storm-padlock-cache.js')

      const cache = new StormPadlockCache()
      const expectedValue = Symbol('expectedValue')
      cache._cache.get.mockReturnValueOnce(expectedValue)

      expect(await cache.getCachedToken()).toBe(expectedValue)
      done()
    })
  })

  it('updates the cache with the correct values when setCachedToken() is called', done => {
    jest.isolateModules(async () => {
      const { StormPadlockCache } = require('../storm-padlock-cache.js')
      const expectedToken = Symbol('expectedToken')
      const timeoutFromApi = 60
      const expectedTimeout = 30000

      const cache = new StormPadlockCache()

      await cache.setCachedToken(expectedToken, timeoutFromApi)

      expect(cache._cache.set).toHaveBeenCalledWith('storm_token', expectedToken, expectedTimeout)
      done()
    })
  })

  it('does not reduce the timeout to a value below zero', done => {
    jest.isolateModules(async () => {
      const { StormPadlockCache } = require('../storm-padlock-cache.js')
      const expectedToken = Symbol('expectedToken')
      const timeoutFromApi = 29
      const expectedTimeout = 0

      const cache = new StormPadlockCache()

      await cache.setCachedToken(expectedToken, timeoutFromApi)

      expect(cache._cache.set).toHaveBeenCalledWith('storm_token', expectedToken, expectedTimeout)
      done()
    })
  })

  it('disconnects when disconnect() is called', done => {
    jest.isolateModules(async () => {
      const { StormPadlockCache } = require('../storm-padlock-cache.js')

      const cache = new StormPadlockCache()

      await cache.disconnect()

      expect(cache._cache.disconnect).toHaveBeenCalledTimes(1)
      done()
    })
  })
})
