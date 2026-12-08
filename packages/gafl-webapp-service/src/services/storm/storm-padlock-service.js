import { StormPadlockCache } from './storm-padlock-cache.js'

const STORM_PADLOCK_API_TIMEOUT_MS_DEFAULT = 20000

const requestUser = async email => {
  const token = await getBearerToken()
  const timeout = Number.parseInt(process.env.STORM_PADLOCK_API_TIMEOUT_MS) || STORM_PADLOCK_API_TIMEOUT_MS_DEFAULT
  const url = `${process.env.STORM_PADLOCK_API_USER_URL}?username=${email}`
  const options = {
    method: 'get',
    headers: {
      accept: 'application/json, application/problem+json',
      authorization: `Bearer ${token}`
    },
    signal: AbortSignal.timeout(timeout)
  }

  try {
    return await fetch(url, options)
  } catch (err) {
    console.error(`Error requesting User for ${email} from Storm API`, err)
    throw err
  }
}

const requestBearerToken = async () => {
  const encodedCredentials = btoa(`${process.env.STORM_PADLOCK_CLIENT_ID}:${process.env.STORM_PADLOCK_CLIENT_SECRET}`)
  const timeout = Number.parseInt(process.env.STORM_PADLOCK_API_TIMEOUT_MS) || STORM_PADLOCK_API_TIMEOUT_MS_DEFAULT

  try {
    return await fetch(process.env.STORM_PADLOCK_API_TOKEN_URL, {
      method: 'post',
      headers: {
        accept: 'application/json',
        authorization: `Basic ${encodedCredentials}`,
        'content-type': 'application/x-www-form-urlencoded'
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(timeout)
    })
  } catch (err) {
    console.error('Error requesting Bearer token from Storm API', err)
    throw err
  }
}

const retrieveAndCacheToken = async cache => {
  const response = await (async () => {
    try {
      return await requestBearerToken()
    } catch (e) {
      await cache.disconnect()
      throw e
    }
  })()

  if (response.ok) {
    const { access_token: token, expires_in: timeout } = await response.json()
    await cache.setCachedToken(token, timeout)
    return token
  } else {
    const responseData = {
      status: response.status,
      statusText: response.statusText
    }
    throw new Error('Failure retrieving Bearer token from Storm API', responseData)
  }
}

export const getBearerToken = async () => {
  const cache = new StormPadlockCache()
  const token = (await cache.getCachedToken()) || (await retrieveAndCacheToken(cache))
  await cache.disconnect()
  return token
}

export const getUserId = async email => {
  const response = await requestUser(email)

  if (response.ok) {
    const { userId } = await response.json()
    return userId
  } else {
    const responseData = {
      status: response.status,
      statusText: response.statusText
    }
    console.log(responseData)
    throw new Error(`Failure retrieving UserId for ${email} from Storm API`, responseData)
  }
}
