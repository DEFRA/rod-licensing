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
jest.mock('crypto', () => ({
  createCipheriv: jest.fn().mockImplementation(() => {
    return {
      final: jest.fn(),
      update: jest.fn()
    }
  }),
  createDecipheriv: jest.fn().mockImplementation(() => {
    return {
      final: jest.fn(),
      update: jest.fn()
    }
  }),
  randomBytes: jest.fn(() => 'a nice long string')
}))

describe('storm-padlock-cache', () => {
  beforeEach(() => {
    jest.clearAllMocks()

    process.env.REDIS_HOST = 'localhost'
    process.env.REDIS_PASSWORD = 'foo123'
    process.env.REDIS_PORT = '1234'
    process.env.STORM_PADLOCK_TOKEN_KEY = 'super_secure_key'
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

  describe('getCachedToken', () => {
    it('checks the contents of the cache', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')

        const cache = new StormPadlockCache()

        await cache.getCachedToken()

        expect(cache._cache.get).toHaveBeenCalledWith('storm_token')
        done()
      })
    })

    describe('when the cache has data', () => {
      const mockCacheGet = (cache, overrides = {}) => {
        cache._cache.get.mockReturnValueOnce({
          iv: 'a string',
          encryptedToken: 'another longer string',
          ...overrides
        })
      }

      it('gets the encryption key', done => {
        jest.isolateModules(async () => {
          const { StormPadlockCache } = require('../storm-padlock-cache.js')

          const bufferSpy = jest.spyOn(Buffer, 'from')
          const cache = new StormPadlockCache()
          mockCacheGet(cache)

          await cache.getCachedToken()

          expect(bufferSpy).toHaveBeenCalledWith(process.env.STORM_PADLOCK_TOKEN_KEY, 'hex')
          done()
        })
      })

      it('calls createDecipheriv with the correct arguments', done => {
        jest.isolateModules(async () => {
          const { StormPadlockCache } = require('../storm-padlock-cache.js')
          const crypto = require('crypto')

          const createDecipherivSpy = jest.spyOn(crypto, 'createDecipheriv')

          const cache = new StormPadlockCache()
          mockCacheGet(cache)

          await cache.getCachedToken()

          expect(createDecipherivSpy).toHaveBeenCalledWith('aes-256-cbc', expect.any(Buffer), expect.any(Buffer))
          done()
        })
      })

      it('uses the stored iv to decrypt', done => {
        jest.isolateModules(async () => {
          const { StormPadlockCache } = require('../storm-padlock-cache.js')

          const bufferSpy = jest.spyOn(Buffer, 'from')
          const expectedIv = 'what a lovely iv'
          const cache = new StormPadlockCache()
          mockCacheGet(cache, { iv: expectedIv })

          await cache.getCachedToken()

          expect(bufferSpy).toHaveBeenCalledWith(expectedIv, 'hex')
          done()
        })
      })

      it('decrypts the encrypted token', done => {
        jest.isolateModules(async () => {
          const { StormPadlockCache } = require('../storm-padlock-cache.js')
          const crypto = require('crypto')

          const decipherUpdateSpy = jest.fn()
          crypto.createDecipheriv.mockImplementationOnce(() => {
            return {
              final: jest.fn(),
              update: decipherUpdateSpy
            }
          })

          const expectedEncryptedToken = Symbol('expectedEncryptedToken')

          const cache = new StormPadlockCache()
          mockCacheGet(cache, { encryptedToken: expectedEncryptedToken })

          await cache.getCachedToken()

          expect(decipherUpdateSpy).toHaveBeenCalledWith(expectedEncryptedToken, 'hex', 'utf8')
          done()
        })
      })

      it('finalises the decryption', done => {
        jest.isolateModules(async () => {
          const { StormPadlockCache } = require('../storm-padlock-cache.js')
          const crypto = require('crypto')

          const decipherFinalSpy = jest.fn()
          crypto.createDecipheriv.mockImplementationOnce(() => {
            return {
              final: decipherFinalSpy,
              update: jest.fn()
            }
          })

          const cache = new StormPadlockCache()
          mockCacheGet(cache)

          await cache.getCachedToken()

          expect(decipherFinalSpy).toHaveBeenCalledWith('utf8')
          done()
        })
      })

      it('returns the decrypted token from the cache', done => {
        jest.isolateModules(async () => {
          const { StormPadlockCache } = require('../storm-padlock-cache.js')
          const crypto = require('crypto')

          crypto.createDecipheriv.mockImplementationOnce(() => {
            return {
              final: jest.fn(() => '!'),
              update: jest.fn(() => 'what a lovely token')
            }
          })

          const cache = new StormPadlockCache()
          mockCacheGet(cache)

          expect(await cache.getCachedToken()).toBe('what a lovely token!')
          done()
        })
      })
    })

    it('does not attempt to decrypt when the cache is empty', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const crypto = require('crypto')

        const createDecipherivSpy = jest.spyOn(crypto, 'createDecipheriv')

        const cache = new StormPadlockCache()
        cache._cache.get.mockReturnValueOnce(null)

        expect(createDecipherivSpy).not.toHaveBeenCalled()
        done()
      })
    })
  })

  describe('setCachedToken', () => {
    it('gets the encryption key', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')

        const bufferSpy = jest.spyOn(Buffer, 'from')
        const cache = new StormPadlockCache()

        await cache.setCachedToken('foo', 100)

        expect(bufferSpy).toHaveBeenCalledWith(process.env.STORM_PADLOCK_TOKEN_KEY, 'hex')
        done()
      })
    })

    it('generates an iv', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const crypto = require('crypto')

        const randomBytesSpy = jest.spyOn(crypto, 'randomBytes')

        const cache = new StormPadlockCache()
        await cache.setCachedToken('foo', 100)

        expect(randomBytesSpy).toHaveBeenCalledWith(16)
        done()
      })
    })

    it('calls createCipheriv with the correct arguments', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const crypto = require('crypto')

        const createCipherivSpy = jest.spyOn(crypto, 'createCipheriv')
        const expectedIv = 'what a lovely iv'
        crypto.randomBytes.mockReturnValueOnce(expectedIv)

        const cache = new StormPadlockCache()

        await cache.setCachedToken('foo', 100)

        expect(createCipherivSpy).toHaveBeenCalledWith('aes-256-cbc', expect.any(Buffer), expectedIv)
        done()
      })
    })

    it('encrypts the encrypted token', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const crypto = require('crypto')

        const cipherUpdateSpy = jest.fn()
        crypto.createCipheriv.mockImplementationOnce(() => {
          return {
            final: jest.fn(),
            update: cipherUpdateSpy
          }
        })

        const expectedToken = Symbol('expectedToken')
        const cache = new StormPadlockCache()

        await cache.setCachedToken(expectedToken, 100)

        expect(cipherUpdateSpy).toHaveBeenCalledWith(expectedToken, 'utf8', 'hex')
        done()
      })
    })

    it('finalises the encryption', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const crypto = require('crypto')

        const cipherFinalSpy = jest.fn()
        crypto.createCipheriv.mockImplementationOnce(() => {
          return {
            final: cipherFinalSpy,
            update: jest.fn()
          }
        })

        const cache = new StormPadlockCache()

        await cache.setCachedToken('foo', 100)

        expect(cipherFinalSpy).toHaveBeenCalledWith('hex')
        done()
      })
    })

    it('caches the encrypted token', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')

        const crypto = require('crypto')

        const expectedEncryptedToken = 'what a lovely encrypted token!'
        const expectedIv = 'what a lovely iv'
        const expectedEncryptedData = {
          encryptedToken: expectedEncryptedToken,
          iv: expectedIv
        }

        crypto.randomBytes.mockReturnValueOnce(expectedIv)
        crypto.createCipheriv.mockImplementationOnce(() => {
          return {
            final: jest.fn(() => '!'),
            update: jest.fn(() => 'what a lovely encrypted token')
          }
        })

        const cache = new StormPadlockCache()

        await cache.setCachedToken('foo', 100)

        expect(cache._cache.set).toHaveBeenCalledWith('storm_token', expectedEncryptedData, expect.any(Number))
        done()
      })
    })

    it('calculates and caches the correct timeout', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const timeoutFromApi = 60
        const expectedTimeout = 30000

        const cache = new StormPadlockCache()

        await cache.setCachedToken('foo', timeoutFromApi)

        expect(cache._cache.set).toHaveBeenCalledWith('storm_token', expect.any(Object), expectedTimeout)
        done()
      })
    })

    it('does not reduce the timeout to a value below zero', done => {
      jest.isolateModules(async () => {
        const { StormPadlockCache } = require('../storm-padlock-cache.js')
        const timeoutFromApi = 29
        const expectedTimeout = 0

        const cache = new StormPadlockCache()

        await cache.setCachedToken('foo', timeoutFromApi)

        expect(cache._cache.set).toHaveBeenCalledWith('storm_token', expect.any(Object), expectedTimeout)
        done()
      })
    })
  })

  describe('disconnect', () => {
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
})
