import { createCache } from 'cache-manager'
import Keyv from 'keyv'
import KeyvRedis from '@keyv/redis'
import { REDIS_PORT_DEFAULT } from '../../constants.js'

export class StormPadlockCache {
  constructor () {
    // TODO: Have local memory fallback for testing, like other cache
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
    const timeoutInMilliconds = timeout * 1000
    await this._cache.set('storm_token', value, timeoutInMilliconds)
  }

  async disconnect () {
    await this._cache.disconnect()
  }
}
