import { createCache } from 'cache-manager'
import Keyv from 'keyv'
import KeyvRedis from '@keyv/redis'
import crypto from 'node:crypto'
import { REDIS_PORT_DEFAULT } from '../../constants.js'

export class StormPadlockCache {
  #cache

  constructor () {
    this.#cache = createCache({
      stores: [
        new Keyv({
          store: new KeyvRedis({
            socket: {
              host: process.env.REDIS_HOST,
              port: process.env.REDIS_PORT || REDIS_PORT_DEFAULT,
              password: process.env.REDIS_PASSWORD,
              tls: {}
            }
          })
        })
      ]
    })
  }

  #getEncryptionKey () {
    return Buffer.from(process.env.STORM_PADLOCK_TOKEN_KEY, 'hex')
  }

  async #encryptToken (token) {
    const key = this.#getEncryptionKey()

    const iv = crypto.randomBytes(16)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)

    const cipherData = cipher.update(token, 'utf8', 'hex')
    const encryptedToken = cipherData + cipher.final('hex')

    return {
      iv: iv.toString('hex'),
      encryptedToken,
      authTag: cipher.getAuthTag()
    }
  }

  async #decryptToken (cachedData) {
    const { encryptedToken, iv, authTag } = cachedData
    const key = this.#getEncryptionKey()
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'))
    decipher.setAuthTag(authTag)

    const decipherData = decipher.update(encryptedToken, 'hex', 'utf8')
    const decryptedToken = decipherData + decipher.final('utf8')

    return decryptedToken
  }

  async getCachedToken () {
    const cachedData = await this.#cache.get('storm_token')

    if (cachedData) {
      const token = await this.#decryptToken(cachedData.encryptedData)
      return { token, cookie: cachedData.cookie }
    } else {
      return null
    }
  }

  async setCachedToken (value, timeout, cookie) {
    const encryptedData = await this.#encryptToken(value)

    // We shave 30 seconds off the provided cache timeout, to allow for any delays in the API.
    // This should reduce the risk of us trying to call the API with an expired token.
    // The timeout value should never be below zero.
    const TIMEOUT_WIGGLE_ROOM_IN_SECONDS = 30
    const timeoutWithWiggleRoom = Math.max(timeout - TIMEOUT_WIGGLE_ROOM_IN_SECONDS, 0)
    const timeoutInMilliseconds = timeoutWithWiggleRoom * 1000

    await this.#cache.set('storm_token', { encryptedData, cookie }, timeoutInMilliseconds)
  }

  async disconnect () {
    await this.#cache.disconnect()
  }
}
