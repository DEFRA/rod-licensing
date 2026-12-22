import db from 'debug'
import { StormPadlockCache } from './storm-padlock-cache.js'
import { licenceTypeAndLengthDisplay } from '../../processors/licence-type-display.js'

const debug = db('webapp:storm-padlock-service')

const STORM_PADLOCK_API_TIMEOUT_MS_DEFAULT = 20000
const getTimeout = () => Number.parseInt(process.env.STORM_PADLOCK_API_TIMEOUT_MS) || STORM_PADLOCK_API_TIMEOUT_MS_DEFAULT

const cardholderName = permission => {
  if (permission.isLicenceForYou) {
    return `${permission.licensee.firstName} ${permission.licensee.lastName}`
  } else {
    return ''
  }
}

const buildPaymentBody = (userId, request, transaction) => {
  return {
    userId,
    lockInterface: process.env.STORM_PADLOCK_LOCK_INTERFACE,
    checkUserReadyForPayment: true,
    padlockData: {
      oneTimeToken: {
        value: transaction.payment.one_time_token,
        readonly: true
      },
      transactionAmount: {
        value: transaction.cost.toString(),
        readonly: true
      },
      cardName: {
        value: cardholderName(transaction.permissions[0]),
        readonly: false
      },
      reference: {
        value: transaction.payment.payment_id,
        readonly: true
      },
      Description: {
        value: licenceTypeAndLengthDisplay(transaction.permissions[0], request.i18n.getCatalog()),
        readonly: true
      },
      TransactionReference: {
        value: transaction.id,
        readonly: true
      }
    }
  }
}

const requestPadlockPayment = async (userId, request, transaction) => {
  const { cookie, token } = await getBearerToken()
  const url = process.env.STORM_PADLOCK_API_INITIATE_PAYMENT_URL
  const paymentBody = buildPaymentBody(userId, request, transaction)

  try {
    return await fetch(url, {
      method: 'post',
      headers: {
        accept: 'application/problem+json',
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        cookie
      },
      body: JSON.stringify(paymentBody),
      signal: AbortSignal.timeout(getTimeout())
    })
  } catch (err) {
    console.error('Error requesting InitiatePayment in Storm API', err)
    throw err
  }
}

const requestUser = async email => {
  const { cookie, token } = await getBearerToken()
  const url = `${process.env.STORM_PADLOCK_API_USER_URL}?username=${email}`

  try {
    return await fetch(url, {
      method: 'get',
      headers: {
        accept: 'application/json, application/problem+json',
        authorization: `Bearer ${token}`,
        cookie
      },
      signal: AbortSignal.timeout(getTimeout())
    })
  } catch (err) {
    console.error(`Error requesting User for ${email} from Storm API`, err)
    throw err
  }
}

const requestBearerToken = async () => {
  const encodedCredentials = btoa(`${process.env.STORM_PADLOCK_CLIENT_ID}:${process.env.STORM_PADLOCK_CLIENT_SECRET}`)

  try {
    return await fetch(process.env.STORM_PADLOCK_API_TOKEN_URL, {
      method: 'post',
      headers: {
        accept: 'application/json',
        authorization: `Basic ${encodedCredentials}`,
        'content-type': 'application/x-www-form-urlencoded'
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(getTimeout())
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
    const cookie = response.headers.getSetCookie()[0]
    const { access_token: token, expires_in: timeout } = await response.json()

    await cache.setCachedToken(token, timeout, cookie)

    return { token, cookie }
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
  const { cookie, token } = (await cache.getCachedToken()) || (await retrieveAndCacheToken(cache))
  await cache.disconnect()
  return { cookie, token }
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
    throw new Error(`Failure retrieving UserId for ${email} from Storm API`, responseData)
  }
}

export const sendPaymentToPadlock = async (userId, request, transaction) => {
  const response = await requestPadlockPayment(userId, request, transaction)

  if (response.ok) {
    const resBody = await response.json()
    debug('Payment initiated in Storm Padlock:', resBody)
  } else {
    const responseData = {
      status: response.status,
      statusText: response.statusText
    }
    throw new Error('Failure sending payment to Storm API', responseData)
  }
}
