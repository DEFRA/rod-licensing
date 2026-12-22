import { getBearerToken, getUserId, sendPaymentToPadlock } from '../storm-padlock-service.js'
import { StormPadlockCache } from '../storm-padlock-cache.js'
import { licenceTypeAndLengthDisplay } from '../../../processors/licence-type-display.js'
import db from 'debug'

jest.mock('../storm-padlock-cache.js', () => {
  return {
    StormPadlockCache: jest.fn().mockImplementation(() => {
      return {
        getCachedToken: jest.fn(async () => {}),
        setCachedToken: jest.fn(async () => {}),
        disconnect: jest.fn(async () => {})
      }
    })
  }
})

jest.mock('../../../processors/licence-type-display.js')

jest.mock('debug', () => jest.fn(() => jest.fn()))
const { value: debug } = db.mock.results[db.mock.calls.findIndex(c => c[0] === 'webapp:storm-padlock-service')]

describe('storm-padlock-service', () => {
  describe('getBearerToken', () => {
    const mockFetchSuccessResponse = ({ accessToken = 'foo', expiresIn = 1000, cookies = 'gateway_aff=bar' } = {}) => {
      globalThis.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        headers: {
          getSetCookie: () => [...cookies]
        },
        json: () => ({
          access_token: accessToken,
          expires_in: expiresIn
        })
      })
    }

    const mockFetchErrorResponse = error => {
      globalThis.fetch = jest.fn().mockRejectedValueOnce(error)
    }

    const mockFetchFailureResponse = (status, statusText) => {
      globalThis.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status, statusText })
    }

    beforeEach(() => {
      jest.clearAllMocks()

      process.env.STORM_PADLOCK_API_TIMEOUT_MS = '10000'
      process.env.STORM_PADLOCK_API_TOKEN_URL = 'https://www.example.com/'
      process.env.STORM_PADLOCK_CLIENT_ID = 'client_id'
      process.env.STORM_PADLOCK_CLIENT_SECRET = 'client_secret'
    })

    it('sets up the cache', async () => {
      mockFetchSuccessResponse()

      await getBearerToken()

      expect(StormPadlockCache).toHaveBeenCalledTimes(1)
    })

    it('checks if the token is already cached', async () => {
      const getCachedTokenSpy = jest.fn(async () => {})
      StormPadlockCache.mockImplementationOnce(() => {
        return {
          getCachedToken: getCachedTokenSpy,
          setCachedToken: jest.fn(async () => {}),
          disconnect: jest.fn(async () => {})
        }
      })
      mockFetchSuccessResponse()

      await getBearerToken()

      expect(getCachedTokenSpy).toHaveBeenCalledTimes(1)
    })

    describe('when the token is already cached', () => {
      const mockCachedToken = ({ cookie = 'cookie123', token = 'token456' } = {}) => {
        StormPadlockCache.mockImplementationOnce(() => {
          return {
            getCachedToken: jest.fn(async () => ({ cookie, token })),
            setCachedToken: jest.fn(async () => {}),
            disconnect: jest.fn(async () => {})
          }
        })
      }

      it('returns the cached token and cookie', async () => {
        const expectedCookie = Symbol('expectedCookie')
        const expectedToken = Symbol('expectedToken')
        mockCachedToken({ cookie: expectedCookie, token: expectedToken })

        const tokenData = await getBearerToken()

        expect(tokenData).toEqual({ cookie: expectedCookie, token: expectedToken })
      })

      it('does not call fetch', async () => {
        globalThis.fetch = jest.fn()
        mockCachedToken()

        await getBearerToken()

        expect(fetch).not.toHaveBeenCalled()
      })

      it('does not update the cache', async () => {
        const setCachedTokenSpy = jest.fn(async () => {})
        StormPadlockCache.mockImplementationOnce(() => {
          return {
            getCachedToken: jest.fn(async () => 'foo'),
            setCachedToken: setCachedTokenSpy,
            disconnect: jest.fn(async () => {})
          }
        })

        await getBearerToken()

        expect(setCachedTokenSpy).not.toHaveBeenCalled()
      })

      it('disconnects from the cache', async () => {
        const disconnectSpy = jest.fn(async () => {})
        StormPadlockCache.mockImplementationOnce(() => {
          return {
            getCachedToken: jest.fn(async () => 'foo'),
            setCachedToken: jest.fn(async () => {}),
            disconnect: disconnectSpy
          }
        })

        await getBearerToken()

        expect(disconnectSpy).toHaveBeenCalledTimes(1)
      })
    })

    describe('when the token is not currently cached', () => {
      it('sends expected fetch request', async () => {
        mockFetchSuccessResponse()
        const timeoutSpy = jest.spyOn(AbortSignal, 'timeout').mockImplementationOnce(() => {})

        await getBearerToken()

        expect(fetch).toHaveBeenCalledWith('https://www.example.com/', {
          method: 'post',
          headers: {
            accept: 'application/json',
            authorization: 'Basic Y2xpZW50X2lkOmNsaWVudF9zZWNyZXQ=',
            'content-type': 'application/x-www-form-urlencoded'
          },
          body: 'grant_type=client_credentials',
          signal: expect(timeoutSpy).toHaveBeenCalledWith(10000)
        })
      })

      it.each(['foo', null, undefined])(
        'falls back to the default of 20000 if no valid STORM_PADLOCK_API_TIMEOUT_MS is provided',
        async invalidTimeout => {
          process.env.STORM_PADLOCK_API_TIMEOUT_MS = invalidTimeout
          mockFetchSuccessResponse()
          const timeoutSpy = jest.spyOn(AbortSignal, 'timeout').mockImplementationOnce(() => {})

          await getBearerToken()

          expect(timeoutSpy).toHaveBeenCalledWith(20000)
        }
      )

      it.each([
        [Symbol('expectedCookie'), ['something else', 'another something else']],
        [Symbol('anotherCookie'), ['nope']],
        [Symbol('put that cookie down!'), []]
      ])(
        'updates the cache with the correct token value, token timeout and gateway affinity cookie',
        async (expectedCookie, additionalCookies) => {
          const setCachedTokenSpy = jest.fn(async () => {})
          StormPadlockCache.mockImplementationOnce(() => {
            return {
              getCachedToken: jest.fn(async () => {}),
              setCachedToken: setCachedTokenSpy,
              disconnect: jest.fn(async () => {})
            }
          })

          const expectedToken = Symbol('expectedToken')
          const expectedTimeout = Symbol('expectedTimeout')
          mockFetchSuccessResponse({
            accessToken: expectedToken,
            expiresIn: expectedTimeout,
            cookies: [expectedCookie, ...additionalCookies]
          })

          await getBearerToken()

          expect(setCachedTokenSpy).toHaveBeenCalledWith(expectedToken, expectedTimeout, expectedCookie)
        }
      )

      it('returns the token and cookie', async () => {
        const expectedToken = Symbol('expectedToken')
        const expectedCookie = Symbol('expectedCookie')
        mockFetchSuccessResponse({ accessToken: expectedToken, cookies: [expectedCookie] })

        const tokenData = await getBearerToken()

        expect(tokenData).toEqual({ token: expectedToken, cookie: expectedCookie })
      })

      it('disconnects from the cache', async () => {
        const disconnectSpy = jest.fn(async () => {})
        StormPadlockCache.mockImplementationOnce(() => {
          return {
            getCachedToken: jest.fn(async () => {}),
            setCachedToken: jest.fn(async () => {}),
            disconnect: disconnectSpy
          }
        })
        mockFetchSuccessResponse()

        await getBearerToken()

        expect(disconnectSpy).toHaveBeenCalledTimes(1)
      })

      describe('when fetch throws an error', () => {
        it('logs the correct error message', async () => {
          const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
          const expectedError = new Error('Bad!')
          mockFetchErrorResponse(expectedError)

          try {
            await getBearerToken()
          } catch (error) {
            expect(consoleErrorSpy).toHaveBeenCalledWith('Error requesting Bearer token from Storm API', expectedError)
          }
        })

        it('throws the error', async () => {
          const expectedError = new Error('Bad!')
          mockFetchErrorResponse(expectedError)

          await expect(getBearerToken()).rejects.toThrow(expectedError)
        })

        it('does not update the cache', async () => {
          const setCachedTokenSpy = jest.fn(async () => {})
          StormPadlockCache.mockImplementationOnce(() => {
            return {
              getCachedToken: jest.fn(async () => {}),
              setCachedToken: setCachedTokenSpy,
              disconnect: jest.fn(async () => {})
            }
          })

          mockFetchErrorResponse(new Error('Bad!'))

          try {
            await getBearerToken()
          } catch {
            expect(setCachedTokenSpy).not.toHaveBeenCalled()
          }
        })

        it('disconnects from the cache', async () => {
          const disconnectSpy = jest.fn(async () => {})
          StormPadlockCache.mockImplementationOnce(() => {
            return {
              getCachedToken: jest.fn(async () => {}),
              setCachedToken: jest.fn(async () => {}),
              disconnect: disconnectSpy
            }
          })
          mockFetchErrorResponse(new Error('Bad!'))

          try {
            await getBearerToken()
          } catch {
            expect(disconnectSpy).toHaveBeenCalledTimes(1)
          }
        })
      })

      describe.each([
        [400, 'Bad Request'],
        [401, 'Unauthorized']
      ])('when fetch returns an unsuccessful %d response', (status, statusText) => {
        it('throws the error', async () => {
          mockFetchFailureResponse(status, statusText)

          await expect(getBearerToken()).rejects.toThrow('Failure retrieving Bearer token from Storm API', { status, statusText })
        })
      })
    })
  })

  describe('getStormUser', () => {
    const mockCachedToken = ({ cookie = 'cookie123', token = 'token456' } = {}) => {
      StormPadlockCache.mockImplementationOnce(() => {
        return {
          getCachedToken: jest.fn(async () => ({ cookie, token })),
          disconnect: jest.fn(async () => {})
        }
      })
    }

    const mockFetchSuccessResponse = (userId = '123') => {
      globalThis.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        json: () => ({
          username: 'fish@example.com',
          userId,
          organisation: 456,
          firstName: 'Fishy',
          lastName: 'Friend'
        })
      })
    }

    const mockFetchErrorResponse = error => {
      globalThis.fetch = jest.fn().mockRejectedValueOnce(error)
    }

    const mockFetchFailureResponse = (status, statusText) => {
      globalThis.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status, statusText })
    }

    beforeEach(() => {
      jest.clearAllMocks()

      process.env.STORM_PADLOCK_API_TIMEOUT_MS = '10000'
      process.env.STORM_PADLOCK_API_USER_URL = 'https://www.example.com/users'
    })

    it.each([
      ['user@example.com', 'nice_cached_cookie', 'nice-cached-token', 'https://www.example.com/api'],
      ['AnotherUser@example.com', 'ANOTHER COOKIE', 'another-token', 'https://test.example.com/users'],
      ['user.the.3rd@example.com', 'cookie1111', 'token999999', 'https://example.com/userApi']
    ])('sends expected fetch request', async (email, cookie, token, url) => {
      process.env.STORM_PADLOCK_API_USER_URL = url
      mockCachedToken({ cookie, token })
      mockFetchSuccessResponse()

      const timeoutSpy = jest.spyOn(AbortSignal, 'timeout').mockImplementationOnce(() => {})
      const expectedUrl = `${url}?username=${email}`

      await getUserId(email)

      expect(fetch).toHaveBeenCalledWith(expectedUrl, {
        method: 'get',
        headers: {
          accept: 'application/json, application/problem+json',
          authorization: `Bearer ${token}`,
          cookie
        },
        signal: expect(timeoutSpy).toHaveBeenCalledWith(10000)
      })
    })

    it('returns the userId', async () => {
      mockCachedToken()
      const expectedId = Symbol('expectedId')
      mockFetchSuccessResponse(expectedId)

      const id = await getUserId()

      expect(id).toBe(expectedId)
    })

    describe('when fetch throws an error', () => {
      it('logs the correct error message', async () => {
        mockCachedToken()
        const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
        const expectedError = new Error('Bad!')
        mockFetchErrorResponse(expectedError)

        try {
          await getUserId('user@example.com')
        } catch (error) {
          expect(consoleErrorSpy).toHaveBeenCalledWith('Error requesting User for user@example.com from Storm API', expectedError)
        }
      })

      it('throws the error', async () => {
        mockCachedToken()
        const expectedError = new Error('Bad!')
        mockFetchErrorResponse(expectedError)

        await expect(getUserId('user@example.com')).rejects.toThrow(expectedError)
      })
    })

    describe.each([
      [400, 'Bad Request'],
      [401, 'Unauthorized'],
      [404, 'Not Found']
    ])('when fetch returns an unsuccessful %d response', (status, statusText) => {
      it('throws the error', async () => {
        mockCachedToken()
        mockFetchFailureResponse(status, statusText)

        await expect(getUserId('user@example.com')).rejects.toThrow('Failure retrieving UserId for user@example.com from Storm API', {
          status,
          statusText
        })
      })
    })
  })

  describe('sendPaymentToPadlock', () => {
    const mockCachedToken = ({ cookie = 'cookie123', token = 'token456' } = {}) => {
      StormPadlockCache.mockImplementationOnce(() => {
        return {
          getCachedToken: jest.fn(async () => ({ cookie, token })),
          disconnect: jest.fn(async () => {})
        }
      })
    }

    const mockFetchSuccessResponse = (resBody = {}) => {
      globalThis.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: () => resBody
      })
    }

    const mockFetchErrorResponse = error => {
      globalThis.fetch = jest.fn().mockRejectedValueOnce(error)
    }

    const mockFetchFailureResponse = (status, statusText) => {
      globalThis.fetch = jest.fn().mockResolvedValueOnce({ ok: false, status, statusText })
    }

    const getMockRequest = () => ({
      i18n: {
        getCatalog: () => ({})
      }
    })

    const getMockTransaction = ({
      cost = '10.00',
      id = '123',
      paymentId = '456',
      oneTimeToken = '789',
      firstName = 'Trout',
      lastName = 'Smith',
      isLicenceForYou = true
    } = {}) => ({
      cost,
      id,
      payment: {
        payment_id: paymentId,
        one_time_token: oneTimeToken
      },
      permissions: [
        {
          licensee: {
            firstName,
            lastName
          },
          isLicenceForYou
        }
      ]
    })

    beforeEach(() => {
      jest.clearAllMocks()

      process.env.STORM_PADLOCK_API_TIMEOUT_MS = '10000'
      process.env.STORM_PADLOCK_API_INITIATE_PAYMENT_URL = 'https://www.example.com/payment'
    })

    it.each([
      [
        'https://www.example.com/',
        'cookie=very_nice_cookie',
        'authToken1000',
        123,
        { cost: 10, id: 'abc-456', paymentId: 'def-789', oneTimeToken: 'foo', firstName: 'Salmon', lastName: 'Jones' },
        'Twenty-rod licence'
      ],
      [
        'https://payment.example.com/initiate',
        'this-is-my-cached-cookie',
        'this-is-my-cached-auth-token',
        987654321,
        {
          cost: 45.5,
          id: 'this-is-my-transaction-id',
          paymentId: 'this-is-my-payment-id',
          oneTimeToken: 'this-is-my-one-time-token',
          firstName: 'Trout',
          lastName: 'Smith'
        },
        'Just one rod this time'
      ]
    ])('sends expected fetch request', async (url, cookie, token, userId, transactionData, description) => {
      process.env.STORM_PADLOCK_API_INITIATE_PAYMENT_URL = url
      const transaction = getMockTransaction(transactionData)
      licenceTypeAndLengthDisplay.mockReturnValueOnce(description)
      mockCachedToken({ cookie, token })
      mockFetchSuccessResponse()

      const expectedBody = JSON.stringify({
        userId,
        lockInterface: process.env.STORM_PADLOCK_LOCK_INTERFACE,
        checkUserReadyForPayment: true,
        padlockData: {
          oneTimeToken: {
            value: transactionData.oneTimeToken,
            readonly: true
          },
          transactionAmount: {
            value: `${transactionData.cost}`,
            readonly: true
          },
          cardName: {
            value: `${transactionData.firstName} ${transactionData.lastName}`,
            readonly: false
          },
          reference: {
            value: transactionData.paymentId,
            readonly: true
          },
          Description: {
            value: description,
            readonly: true
          },
          TransactionReference: {
            value: transactionData.id,
            readonly: true
          }
        }
      })

      const timeoutSpy = jest.spyOn(AbortSignal, 'timeout').mockImplementationOnce(() => {})

      await sendPaymentToPadlock(userId, getMockRequest(), transaction)

      expect(fetch).toHaveBeenCalledWith(url, {
        method: 'post',
        headers: {
          accept: 'application/problem+json',
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          cookie
        },
        body: expectedBody,
        signal: expect(timeoutSpy).toHaveBeenCalledWith(10000)
      })
    })

    it('does not include the cardholder name when buying on behalf of another angler', async () => {
      mockCachedToken()
      mockFetchSuccessResponse()
      const transaction = getMockTransaction({
        firstName: 'Someone',
        lastName: 'Else',
        isLicenceForYou: false
      })
      const userId = 12345
      const description = 'Ninety-nine rod licence'
      licenceTypeAndLengthDisplay.mockReturnValueOnce(description)

      const expectedBody = JSON.stringify({
        userId,
        lockInterface: process.env.STORM_PADLOCK_LOCK_INTERFACE,
        checkUserReadyForPayment: true,
        padlockData: {
          oneTimeToken: {
            value: transaction.payment.one_time_token,
            readonly: true
          },
          transactionAmount: {
            value: `${transaction.cost}`,
            readonly: true
          },
          cardName: {
            value: '',
            readonly: false
          },
          reference: {
            value: transaction.payment.payment_id,
            readonly: true
          },
          Description: {
            value: description,
            readonly: true
          },
          TransactionReference: {
            value: transaction.id,
            readonly: true
          }
        }
      })

      await sendPaymentToPadlock(userId, getMockRequest(), transaction)

      expect(fetch).toHaveBeenCalledWith('https://www.example.com/payment', expect.objectContaining({ body: expectedBody }))
    })

    it('logs out the response as part of the debug message', async () => {
      const resBody = Symbol('resBody')
      mockCachedToken()
      mockFetchSuccessResponse(resBody)

      await sendPaymentToPadlock(123, getMockRequest(), getMockTransaction())

      expect(debug).toHaveBeenCalledWith('Payment initiated in Storm Padlock:', resBody)
    })

    describe('when fetch throws an error', () => {
      it('logs the correct error message', async () => {
        mockCachedToken()
        const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
        const expectedError = new Error('Bad!')
        mockFetchErrorResponse(expectedError)

        try {
          await sendPaymentToPadlock(123456, getMockRequest(), getMockTransaction())
        } catch (error) {
          expect(consoleErrorSpy).toHaveBeenCalledWith('Error requesting InitiatePayment in Storm API', expectedError)
        }
      })

      it('throws the error', async () => {
        mockCachedToken()
        const expectedError = new Error('Bad!')
        mockFetchErrorResponse(expectedError)

        await expect(sendPaymentToPadlock(123456, getMockRequest(), getMockTransaction())).rejects.toThrow(expectedError)
      })
    })

    describe.each([
      [400, 'Bad Request'],
      [403, 'Forbidden'],
      [500, 'Internal Server Error']
    ])('when fetch returns an unsuccessful %d response', (status, statusText) => {
      it('throws the error', async () => {
        mockCachedToken()
        mockFetchFailureResponse(status, statusText)

        await expect(sendPaymentToPadlock(123456, getMockRequest(), getMockTransaction())).rejects.toThrow(
          'Failure sending payment to Storm API',
          { status, statusText }
        )
      })
    })
  })
})
