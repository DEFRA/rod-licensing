import { createCache } from 'cache-manager'
import Keyv from 'keyv'
import KeyvRedis from '@keyv/redis'
import { REDIS_PORT_DEFAULT } from '../../constants.js'

export class StormPadlockCache {
  constructor () {
    this._cache = createCache({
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

  async getCachedToken () {
    return await this._cache.get('storm_token')
  }

  async setCachedToken (value, timeout) {
    // We shave 30 seconds off the provided cache timeout, to allow for any delays in the API.
    // This should reduce the risk of us trying to call the API with an expired token.
    // The timeout value should never be below zero.
    const timeoutWithWiggleRoom = Math.max(timeout - 30, 0)
    const timeoutInMilliseconds = timeoutWithWiggleRoom * 1000
    await this._cache.set('storm_token', value, timeoutInMilliseconds)
  }

  async disconnect () {
    await this._cache.disconnect()
  }
}
