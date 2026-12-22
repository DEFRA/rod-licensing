import { createCache } from 'cache-manager'
import crypto from 'node:crypto'
import Keyv from 'keyv'
import KeyvRedis from '@keyv/redis'
import { REDIS_PORT_DEFAULT } from '../../../constants.js'
const { StormPadlockCache } = jest.requireActual('../storm-padlock-cache.js')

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
jest.mock('node:crypto', () => ({
  createCipheriv: jest.fn().mockImplementation(() => {
    return {
      getAuthTag: jest.fn(),
      final: jest.fn(),
      update: jest.fn()
    }
  }),
  createDecipheriv: jest.fn().mockImplementation(() => {
    return {
      final: jest.fn(),
      setAuthTag: jest.fn(),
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
    it('instantiates the cache', async () => {
      // eslint-disable-next-line no-new
      new StormPadlockCache()

      expect(createCache).toHaveBeenCalledWith({
        stores: expect.any(Array)
      })
    })

    it('calls Keyv with the correct values during instantiation', async () => {
      // eslint-disable-next-line no-new
      new StormPadlockCache()

      expect(Keyv).toHaveBeenCalledWith({
        store: expect.any(Object)
      })
    })

    it('calls KeyvRedis with the correct values during instantiation', async () => {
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
    })

    it('instantiates using the default Redis port when the port env var is not provided', async () => {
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
    })
  })

  describe('getCachedToken', () => {
    it('checks the contents of the cache', async () => {
      const cacheGetSpy = jest.fn()
      createCache.mockImplementationOnce(() => {
        return { get: cacheGetSpy }
      })
      const cache = new StormPadlockCache()

      await cache.getCachedToken()

      expect(cacheGetSpy).toHaveBeenCalledWith('storm_token')
    })

    describe('when the cache has data', () => {
      const mockCacheGet = (overrides = {}, cookie = 'foo') => {
        createCache.mockImplementationOnce(() => {
          return {
            get: jest.fn(async () => ({
              encryptedData: {
                iv: 'a string',
                encryptedToken: 'another longer string',
                authTag: 'another string entirely',
                ...overrides
              },
              cookie
            }))
          }
        })
      }

      it('gets the encryption key', async () => {
        const bufferSpy = jest.spyOn(Buffer, 'from')
        mockCacheGet()
        const cache = new StormPadlockCache()

        await cache.getCachedToken()

        expect(bufferSpy).toHaveBeenCalledWith(process.env.STORM_PADLOCK_TOKEN_KEY, 'hex')
      })

      it('calls createDecipheriv with the correct arguments', async () => {
        const createDecipherivSpy = jest.spyOn(crypto, 'createDecipheriv')
        mockCacheGet()
        const cache = new StormPadlockCache()

        await cache.getCachedToken()

        expect(createDecipherivSpy).toHaveBeenCalledWith('aes-256-gcm', expect.any(Buffer), expect.any(Buffer))
      })

      it('uses the stored auth tag to decrypt', async () => {
        const decipherSetAuthTagSpy = jest.fn()
        crypto.createDecipheriv.mockImplementationOnce(() => {
          return {
            final: jest.fn(),
            setAuthTag: decipherSetAuthTagSpy,
            update: jest.fn()
          }
        })

        const expectedAuthTag = Symbol('expectedAuthTag')
        mockCacheGet({ authTag: expectedAuthTag })
        const cache = new StormPadlockCache()

        await cache.getCachedToken()

        expect(decipherSetAuthTagSpy).toHaveBeenCalledWith(expectedAuthTag)
      })

      it.each(['nice iv 1', 'another nice iv', 'WOW ANOTHER IV'])('uses the stored iv to decrypt', async expectedIv => {
        const bufferSpy = jest.spyOn(Buffer, 'from')
        mockCacheGet({ iv: expectedIv })
        const cache = new StormPadlockCache()

        await cache.getCachedToken()

        expect(bufferSpy).toHaveBeenCalledWith(expectedIv, 'hex')
      })

      it('decrypts the encrypted token', async () => {
        const decipherUpdateSpy = jest.fn()
        crypto.createDecipheriv.mockImplementationOnce(() => {
          return {
            final: jest.fn(),
            setAuthTag: jest.fn(),
            update: decipherUpdateSpy
          }
        })

        const expectedEncryptedToken = Symbol('expectedEncryptedToken')
        mockCacheGet({ encryptedToken: expectedEncryptedToken })
        const cache = new StormPadlockCache()

        await cache.getCachedToken()

        expect(decipherUpdateSpy).toHaveBeenCalledWith(expectedEncryptedToken, 'hex', 'utf8')
      })

      it('finalises the decryption', async () => {
        const decipherFinalSpy = jest.fn()
        crypto.createDecipheriv.mockImplementationOnce(() => {
          return {
            final: decipherFinalSpy,
            setAuthTag: jest.fn(),
            update: jest.fn()
          }
        })

        mockCacheGet()
        const cache = new StormPadlockCache()

        await cache.getCachedToken()

        expect(decipherFinalSpy).toHaveBeenCalledWith('utf8')
      })

      it.each([
        ['update output', 'final output'],
        ['another update output', 'another final output'],
        ['update value 3', '!']
      ])('returns the decrypted token and cookie from the cache', async (updateValue, finalValue) => {
        crypto.createDecipheriv.mockImplementationOnce(() => {
          return {
            final: jest.fn(() => finalValue),
            setAuthTag: jest.fn(),
            update: jest.fn(() => updateValue)
          }
        })
        const expectedCachedToken = `${updateValue}${finalValue}`
        const cookie = Symbol('cookie')

        mockCacheGet({}, cookie)
        const cache = new StormPadlockCache()

        expect(await cache.getCachedToken()).toEqual({ cookie, token: expectedCachedToken })
      })
    })

    it('does not attempt to decrypt when the cache is empty', async () => {
      const createDecipherivSpy = jest.spyOn(crypto, 'createDecipheriv')

      createCache.mockImplementationOnce(() => {
        return { get: jest.fn(async () => null) }
      })
      const cache = new StormPadlockCache()

      await cache.getCachedToken()

      expect(createDecipherivSpy).not.toHaveBeenCalled()
    })
  })

  describe('setCachedToken', () => {
    it('gets the encryption key', async () => {
      const bufferSpy = jest.spyOn(Buffer, 'from')
      const cache = new StormPadlockCache()

      await cache.setCachedToken('foo', 100, 'cookie')

      expect(bufferSpy).toHaveBeenCalledWith(process.env.STORM_PADLOCK_TOKEN_KEY, 'hex')
    })

    it('generates an iv using randomBytes()', async () => {
      const randomBytesSpy = jest.spyOn(crypto, 'randomBytes')

      const cache = new StormPadlockCache()
      await cache.setCachedToken('foo', 100, 'cookie')

      expect(randomBytesSpy).toHaveBeenCalledWith(16)
    })

    it.each(['this is my iv', 'actually this my iv', 'no wait this is the one'])(
      'calls createCipheriv with the correct arguments',
      async expectedIv => {
        const createCipherivSpy = jest.spyOn(crypto, 'createCipheriv')
        crypto.randomBytes.mockReturnValueOnce(expectedIv)

        const cache = new StormPadlockCache()

        await cache.setCachedToken('foo', 100, 'cookie')

        expect(createCipherivSpy).toHaveBeenCalledWith('aes-256-gcm', expect.any(Buffer), expectedIv)
      }
    )

    it('encrypts the encrypted token', async () => {
      const cipherUpdateSpy = jest.fn()
      crypto.createCipheriv.mockImplementationOnce(() => {
        return {
          getAuthTag: jest.fn(),
          final: jest.fn(),
          update: cipherUpdateSpy
        }
      })

      const expectedToken = Symbol('expectedToken')
      const cache = new StormPadlockCache()

      await cache.setCachedToken(expectedToken, 100, 'cookie')

      expect(cipherUpdateSpy).toHaveBeenCalledWith(expectedToken, 'utf8', 'hex')
    })

    it('finalises the encryption', async () => {
      const cipherFinalSpy = jest.fn()
      crypto.createCipheriv.mockImplementationOnce(() => {
        return {
          getAuthTag: jest.fn(),
          final: cipherFinalSpy,
          update: jest.fn()
        }
      })

      const cache = new StormPadlockCache()

      await cache.setCachedToken('foo', 100, 'cookie')

      expect(cipherFinalSpy).toHaveBeenCalledWith('hex')
    })

    it('gets the auth tag', async () => {
      const cipherGetAuthTagSpy = jest.fn()
      crypto.createCipheriv.mockImplementationOnce(() => {
        return {
          getAuthTag: cipherGetAuthTagSpy,
          final: jest.fn(),
          update: jest.fn()
        }
      })

      const cache = new StormPadlockCache()

      await cache.setCachedToken('foo', 100, 'cookie')

      expect(cipherGetAuthTagSpy).toHaveBeenCalled()
    })

    it.each([
      ['update', 'final', 'authTag', 'iv'],
      ['another update', 'another final', 'another authTag', 'another iv'],
      ['Update the 3rd', 'FINAL THE THIRD', 'AUTHTAG NUMERO TRES', 'IV 3!!!']
    ])('caches the encrypted token', async (updateValue, finalValue, authTagValue, ivValue) => {
      crypto.randomBytes.mockReturnValueOnce(ivValue)
      crypto.createCipheriv.mockImplementationOnce(() => {
        return {
          getAuthTag: jest.fn(() => authTagValue),
          final: jest.fn(() => finalValue),
          update: jest.fn(() => updateValue)
        }
      })

      const cacheSetSpy = jest.fn()
      createCache.mockImplementationOnce(() => {
        return { set: cacheSetSpy }
      })
      const cache = new StormPadlockCache()

      const expectedEncryptedData = {
        encryptedToken: `${updateValue}${finalValue}`,
        iv: ivValue,
        authTag: authTagValue
      }

      await cache.setCachedToken('foo', 100, 'cookie')

      expect(cacheSetSpy).toHaveBeenCalledWith(
        'storm_token',
        expect.objectContaining({ encryptedData: expectedEncryptedData, cookie: expect.any(String) }),
        expect.any(Number)
      )
    })

    it('calculates and caches the correct timeout', async () => {
      const timeoutFromApi = 60
      const expectedTimeout = 30000

      const cacheSetSpy = jest.fn()
      createCache.mockImplementationOnce(() => {
        return { set: cacheSetSpy }
      })
      const cache = new StormPadlockCache()

      await cache.setCachedToken('foo', timeoutFromApi, 'cookie')

      expect(cacheSetSpy).toHaveBeenCalledWith(
        'storm_token',
        expect.objectContaining({ encryptedData: expect.any(Object), cookie: expect.any(String) }),
        expectedTimeout
      )
    })

    it('does not reduce the timeout to a value below zero', async () => {
      const timeoutFromApi = 29
      const expectedTimeout = 0

      const cacheSetSpy = jest.fn()
      createCache.mockImplementationOnce(() => {
        return { set: cacheSetSpy }
      })
      const cache = new StormPadlockCache()

      await cache.setCachedToken('foo', timeoutFromApi, 'cookie')

      expect(cacheSetSpy).toHaveBeenCalledWith(
        'storm_token',
        expect.objectContaining({ encryptedData: expect.any(Object), cookie: expect.any(String) }),
        expectedTimeout
      )
    })

    it('caches the cookie', async () => {
      const expectedCookie = Symbol('cookie')

      const cacheSetSpy = jest.fn()
      createCache.mockImplementationOnce(() => {
        return { set: cacheSetSpy }
      })
      const cache = new StormPadlockCache()

      await cache.setCachedToken('foo', 100, expectedCookie)

      expect(cacheSetSpy).toHaveBeenCalledWith(
        'storm_token',
        expect.objectContaining({ encryptedData: expect.any(Object), cookie: expectedCookie }),
        expect.any(Number)
      )
    })
  })

  describe('disconnect', () => {
    it('disconnects when disconnect() is called', async () => {
      const cacheDisconnectSpy = jest.fn()
      createCache.mockImplementationOnce(() => {
        return { disconnect: cacheDisconnectSpy }
      })
      const cache = new StormPadlockCache()

      await cache.disconnect()

      expect(cacheDisconnectSpy).toHaveBeenCalledTimes(1)
    })
  })
})
