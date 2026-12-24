import { salesApi } from '@defra-fish/connectors-lib'
import { prepareApiTransactionPayload, prepareApiFinalisationPayload } from '../../processors/api-transaction.js'
import { sendPayment, getPaymentStatus, sendRecurringPayment } from '../../services/payment/govuk-pay-service.js'
import { preparePayment, prepareRecurringPaymentAgreement } from '../../processors/payment.js'
import { useStormPadlock } from '../../processors/storm-padlock-helper.js'
import { getUserId, sendPaymentToPadlock } from '../../services/storm/storm-padlock-service.js'
import { COMPLETION_STATUS, RECURRING_PAYMENT } from '../../constants.js'
import { ORDER_COMPLETE, PAYMENT_CANCELLED, PAYMENT_FAILED, FALLBACK_LICENCE, CONTROLLER } from '../../uri.js'
import {
  PAYMENT_JOURNAL_STATUS_CODES,
  GOVUK_PAY_ERROR_STATUS_CODES,
  TRANSACTION_FINALISATION_ERROR_CODES
} from '@defra-fish/business-rules-lib'
import agreedHandler from '../agreed-handler.js'
import Boom from '@hapi/boom'

jest.mock('@defra-fish/business-rules-lib', () => ({
  GOVUK_PAY_ERROR_STATUS_CODES: {
    REJECTED: 'rejected-code',
    EXPIRED: 'expired-code',
    USER_CANCELLED: 'cancelled-code',
    ERROR: 'error-code',
    NOT_FOUND: 'not-found-code'
  },
  PAYMENT_JOURNAL_STATUS_CODES: {
    InProgress: 'in progress payment',
    Cancelled: 'cancelled payment',
    Failed: 'failed payment',
    Expired: 'expired payment',
    Completed: 'completed payment'
  },
  TRANSACTION_FINALISATION_ERROR_CODES: {
    FALLBACK_LICENCE: 'fallback_licence'
  }
}))
jest.mock('@defra-fish/connectors-lib', () => ({
  salesApi: {
    createTransaction: jest.fn(),
    finaliseTransaction: jest.fn(),
    getPaymentJournal: jest.fn(),
    createPaymentJournal: jest.fn(),
    updatePaymentJournal: jest.fn()
  }
}))
jest.mock('../../processors/api-transaction.js')
jest.mock('../../processors/payment.js')
jest.mock('../../processors/storm-padlock-helper.js')
jest.mock('../../services/payment/govuk-pay-service.js')
jest.mock('../../services/storm/storm-padlock-service.js', () => ({
  getUserId: jest.fn(async () => {}),
  sendPaymentToPadlock: jest.fn(async () => {})
}))

describe('agreed-handler', () => {
  beforeEach(() => {
    delete process.env.CHANNEL
    delete process.env.USE_STORM_PADLOCK
    jest.clearAllMocks()
  })

  const transactionWithoutCost = () =>
    jest.fn(async () => ({
      id: 'test-id',
      cost: 0,
      permissions: [{ licensee: {} }]
    }))
  const transactionWithCost = (payment = {}) =>
    jest.fn(async () => ({
      id: 'test-id',
      cost: 100,
      permissions: [{ licensee: {} }],
      payment
    }))

  const statusAgreedButNotPosted = (overrides = {}) =>
    jest.fn(async () => ({
      [COMPLETION_STATUS.agreed]: true,
      [COMPLETION_STATUS.posted]: false,
      ...overrides
    }))
  const statusPaymentCreated = () =>
    jest.fn(async () => ({
      [COMPLETION_STATUS.agreed]: true,
      [COMPLETION_STATUS.posted]: true,
      [COMPLETION_STATUS.paymentCreated]: true
    }))

  const getMockRequest = ({
    transactionGet = jest.fn(async () => {}),
    transactionSet = jest.fn(async () => {}),
    statusGet = jest.fn(async () => {}),
    statusSet = jest.fn(async () => {}),
    auth = {}
  } = {}) => ({
    cache: () => ({
      helpers: {
        transaction: {
          get: transactionGet,
          set: transactionSet
        },
        status: {
          get: statusGet,
          set: statusSet
        }
      }
    }),
    auth
  })

  const getMockResponseToolkit = () => ({
    redirect: jest.fn(uri => ({ uri })),
    redirectWithLanguageCode: jest.fn(uri => ({ uri }))
  })

  describe('main handler', () => {
    describe('when agreed flag is not set', () => {
      it('throws a 403 Forbidden error', async () => {
        const request = getMockRequest({
          transactionGet: jest.fn(async () => ({ id: 'test-id' })),
          statusGet: jest.fn(async () => ({ [COMPLETION_STATUS.agreed]: false }))
        })
        const h = getMockResponseToolkit()

        await expect(agreedHandler(request, h)).rejects.toThrow(Boom.Forbidden)
      })
    })

    describe('when transaction has no id', () => {
      it('generates a new transaction id', async () => {
        const mockTransactionSet = jest.fn(async () => {})
        const request = getMockRequest({
          transactionGet: jest.fn(async () => ({ cost: 0, permissions: [] })),
          transactionSet: mockTransactionSet,
          statusGet: statusAgreedButNotPosted()
        })
        const h = getMockResponseToolkit()

        prepareApiTransactionPayload.mockResolvedValueOnce({})
        salesApi.createTransaction.mockResolvedValueOnce({ cost: 0, permissions: [] })
        prepareApiFinalisationPayload.mockResolvedValueOnce({})
        salesApi.finaliseTransaction.mockResolvedValueOnce({ permissions: [] })

        await agreedHandler(request, h)

        expect(mockTransactionSet).toHaveBeenCalledWith(
          expect.objectContaining({
            id: expect.any(String)
          })
        )
      })
    })
  })

  describe('zero-cost transaction journey', () => {
    describe('skips payment and goes straight to finalization', () => {
      beforeEach(() => {
        prepareApiTransactionPayload.mockResolvedValueOnce({})
        salesApi.createTransaction.mockResolvedValueOnce({ cost: 0, permissions: [] })
        prepareApiFinalisationPayload.mockResolvedValueOnce({})
        salesApi.finaliseTransaction.mockResolvedValueOnce({
          permissions: [
            {
              referenceNumber: 'REF123',
              issueDate: '2024-01-01',
              startDate: '2024-01-01',
              endDate: '2024-12-31',
              licensee: { obfuscatedDob: '01/01' }
            }
          ]
        })
      })

      it('sets posted and finalised status flags', async () => {
        const mockStatusSet = jest.fn(async () => {})
        const request = getMockRequest({
          transactionGet: transactionWithoutCost(),
          statusGet: statusAgreedButNotPosted(),
          statusSet: mockStatusSet
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(mockStatusSet).toHaveBeenCalledWith(
          expect.objectContaining({
            [COMPLETION_STATUS.posted]: true,
            [COMPLETION_STATUS.finalised]: true
          })
        )
      })

      it('redirects to order complete', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithoutCost(),
          statusGet: statusAgreedButNotPosted()
        })
        const toolkit = getMockResponseToolkit()

        await agreedHandler(request, toolkit)

        expect(toolkit.redirectWithLanguageCode).toHaveBeenCalledWith(ORDER_COMPLETE.uri)
      })
    })

    describe('does not create payment journal for zero-cost transaction', () => {
      beforeEach(() => {
        prepareApiTransactionPayload.mockResolvedValueOnce({})
        salesApi.createTransaction.mockResolvedValueOnce({ cost: 0, permissions: [] })
        prepareApiFinalisationPayload.mockResolvedValueOnce({})
        salesApi.finaliseTransaction.mockResolvedValueOnce({ permissions: [{ licensee: {} }] })
      })

      it('does not call createPaymentJournal', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithoutCost(),
          statusGet: statusAgreedButNotPosted()
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(salesApi.createPaymentJournal).not.toHaveBeenCalled()
      })

      it('does not call updatePaymentJournal', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithoutCost(),
          statusGet: statusAgreedButNotPosted()
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(salesApi.updatePaymentJournal).not.toHaveBeenCalled()
      })
    })
  })

  describe('paid transaction journey', () => {
    describe('initial call - creates payment', () => {
      describe('posts to sales API and creates payment', () => {
        const setUpTransactionMocks = (paymentResponseOverrides = {}) => {
          prepareApiTransactionPayload.mockResolvedValueOnce({})
          salesApi.createTransaction.mockResolvedValueOnce({ cost: 100, permissions: [] })
          preparePayment.mockReturnValueOnce({})
          sendPayment.mockResolvedValueOnce({
            payment_id: 'pay123',
            created_date: '2024-01-01',
            state: { status: 'created' },
            payment_provider: 'worldpay',
            _links: {
              next_url: { href: 'https://pay.gov.uk/payment' },
              self: { href: 'https://api/payment' }
            },
            ...paymentResponseOverrides
          })
          salesApi.getPaymentJournal.mockResolvedValueOnce(false)
        }

        it('posts transaction to sales API', async () => {
          setUpTransactionMocks()
          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            statusGet: statusAgreedButNotPosted()
          })

          await agreedHandler(request, getMockResponseToolkit())
          expect(salesApi.createTransaction).toHaveBeenCalled()
        })

        it('sends payment to GOV.UK Pay', async () => {
          setUpTransactionMocks()
          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            statusGet: statusAgreedButNotPosted()
          })

          await agreedHandler(request, getMockResponseToolkit())
          expect(sendPayment).toHaveBeenCalled()
        })

        it('caches the status', async () => {
          setUpTransactionMocks()
          const mockStatusSet = jest.fn(async () => {})
          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            statusGet: statusAgreedButNotPosted(),
            statusSet: mockStatusSet
          })

          await agreedHandler(request, getMockResponseToolkit())

          expect(mockStatusSet).toHaveBeenCalledWith(
            expect.objectContaining({
              [COMPLETION_STATUS.paymentCreated]: true
            })
          )
        })

        it('caches the transaction payment with links when Storm Padlock is not active', async () => {
          useStormPadlock.mockReturnValueOnce(false)
          const expectedPaymentData = {
            state: { status: Symbol('status') },
            payment_id: Symbol('payment_id'),
            payment_provider: Symbol('payment_provider'),
            created_date: Symbol('created_data'),
            _links: {
              next_url: {
                href: Symbol('href')
              },
              self: {
                href: Symbol('self_href')
              }
            }
          }
          setUpTransactionMocks(expectedPaymentData)

          const mockTransactionSet = jest.fn(async () => {})
          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            transactionSet: mockTransactionSet,
            statusGet: statusAgreedButNotPosted()
          })
          await agreedHandler(request, getMockResponseToolkit())

          expect(mockTransactionSet).toHaveBeenCalledWith(
            expect.objectContaining({
              payment: {
                state: expectedPaymentData.state,
                payment_id: expectedPaymentData.payment_id,
                payment_provider: expectedPaymentData.payment_provider,
                created_date: expectedPaymentData.created_date,
                href: expectedPaymentData._links.next_url.href,
                self_href: expectedPaymentData._links.self.href
              }
            })
          )
        })

        it('caches the transaction payment with one_time_token when Storm Padlock is active', async () => {
          useStormPadlock.mockReturnValueOnce(true)
          const expectedPaymentData = {
            state: { status: Symbol('status') },
            payment_id: Symbol('payment_id'),
            payment_provider: Symbol('payment_provider'),
            created_date: Symbol('created_data'),
            _links: {
              auth_url_post: {
                params: {
                  one_time_token: Symbol('one_time_token')
                }
              }
            }
          }
          setUpTransactionMocks(expectedPaymentData)

          const mockTransactionSet = jest.fn(async () => {})
          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            transactionSet: mockTransactionSet,
            statusGet: statusAgreedButNotPosted()
          })
          await agreedHandler(request, getMockResponseToolkit())

          expect(mockTransactionSet).toHaveBeenCalledWith(
            expect.objectContaining({
              payment: {
                state: expectedPaymentData.state,
                payment_id: expectedPaymentData.payment_id,
                payment_provider: expectedPaymentData.payment_provider,
                created_date: expectedPaymentData.created_date,
                one_time_token: expectedPaymentData._links.auth_url_post?.params?.one_time_token
              }
            })
          )
        })

        describe('when Storm Padlock is not active', () => {
          beforeEach(() => {
            useStormPadlock.mockReturnValueOnce(false).mockReturnValueOnce(false)
            setUpTransactionMocks()
          })

          it('redirects to GOV.UK Pay payment page', async () => {
            const request = getMockRequest({
              transactionGet: transactionWithCost(),
              statusGet: statusAgreedButNotPosted()
            })
            const toolkit = getMockResponseToolkit()

            await agreedHandler(request, toolkit)

            expect(toolkit.redirect).toHaveBeenCalledWith('https://pay.gov.uk/payment')
          })

          it('does not try to request the Storm user ID', async () => {
            const request = getMockRequest({
              transactionGet: transactionWithCost(),
              statusGet: statusAgreedButNotPosted()
            })
            const toolkit = getMockResponseToolkit()

            await agreedHandler(request, toolkit)

            expect(getUserId).not.toHaveBeenCalled()
          })

          it('does not try to initialise a payment in Storm Padlock', async () => {
            const request = getMockRequest({
              transactionGet: transactionWithCost(),
              statusGet: statusAgreedButNotPosted()
            })
            const toolkit = getMockResponseToolkit()

            await agreedHandler(request, toolkit)

            expect(sendPaymentToPadlock).not.toHaveBeenCalled()
          })
        })

        describe('when Storm Padlock is active', () => {
          beforeEach(() => {
            useStormPadlock.mockReturnValueOnce(true).mockReturnValueOnce(true)
            setUpTransactionMocks({
              _links: {
                auth_url_post: {
                  params: {
                    one_time_token: Symbol('one_time_token')
                  }
                },
                next_url: { href: 'https://pay.gov.uk/payment' }
              }
            })
          })

          it('requests the Storm user ID with the correct credentials', async () => {
            const expectedEmail = Symbol('email')
            const request = getMockRequest({
              transactionGet: transactionWithCost(),
              statusGet: statusAgreedButNotPosted(),
              auth: {
                credentials: {
                  email: expectedEmail
                }
              }
            })
            const toolkit = getMockResponseToolkit()

            await agreedHandler(request, toolkit)

            expect(getUserId).toHaveBeenCalledWith(expectedEmail)
          })

          it.each([{}, { foo: 'bar' }, { credentials: undefined }, { credentials: { notAnEmail: 123 } }])(
            'throws an error if the request is missing auth credentials',
            async auth => {
              const request = getMockRequest({
                transactionGet: transactionWithCost(),
                statusGet: statusAgreedButNotPosted(),
                auth
              })
              const toolkit = getMockResponseToolkit()

              const error = Boom.badData('Cannot request Storm user ID when the request has no valid auth credentials')

              await expect(agreedHandler(request, toolkit)).rejects.toThrow(error)
            }
          )

          it('initialises a payment in Storm Padlock with the correct arguments', async () => {
            const expectedUserId = Symbol('userId')
            getUserId.mockResolvedValueOnce(expectedUserId)

            const transaction = { cost: 100 }
            const request = getMockRequest({
              transactionGet: jest.fn(async () => transaction),
              statusGet: statusAgreedButNotPosted(),
              auth: {
                credentials: {
                  email: 'user@example.com'
                }
              }
            })
            const toolkit = getMockResponseToolkit()

            await agreedHandler(request, toolkit)

            expect(sendPaymentToPadlock).toHaveBeenCalledWith(expectedUserId, request, transaction)
          })

          it('does not try to redirect to GOV.UK Pay payment page', async () => {
            const request = getMockRequest({
              transactionGet: transactionWithCost(),
              statusGet: statusAgreedButNotPosted(),
              auth: {
                credentials: {
                  email: 'test@example.com'
                }
              }
            })
            const toolkit = getMockResponseToolkit()

            await agreedHandler(request, toolkit)

            expect(toolkit.redirect).not.toHaveBeenCalledWith('https://pay.gov.uk/payment')
          })
        })
      })

      describe('when the payment journal does not exist', () => {
        beforeEach(() => {
          prepareApiTransactionPayload.mockResolvedValueOnce({})
          salesApi.createTransaction.mockResolvedValueOnce({ cost: 100, permissions: [] })
          preparePayment.mockReturnValueOnce({})
          salesApi.getPaymentJournal.mockResolvedValueOnce(false)
        })

        it('creates payment journal', async () => {
          const expectedData = {
            paymentReference: Symbol('paymentId'),
            paymentTimestamp: Symbol('createdDate'),
            paymentStatus: PAYMENT_JOURNAL_STATUS_CODES.InProgress
          }
          sendPayment.mockResolvedValueOnce({
            payment_id: expectedData.paymentReference,
            created_date: expectedData.paymentTimestamp,
            state: {},
            payment_provider: 'worldpay',
            _links: { next_url: { href: 'url' }, self: { href: 'self' } }
          })

          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            statusGet: statusAgreedButNotPosted()
          })
          await agreedHandler(request, getMockResponseToolkit())

          expect(salesApi.createPaymentJournal).toHaveBeenCalledWith('test-id', expectedData)
        })
      })

      describe('when the payment journal already exists', () => {
        beforeEach(() => {
          prepareApiTransactionPayload.mockResolvedValueOnce({})
          salesApi.createTransaction.mockResolvedValueOnce({ cost: 100, permissions: [] })
          preparePayment.mockReturnValueOnce({})
          salesApi.getPaymentJournal.mockResolvedValueOnce(true)
        })

        it('updates the payment journal', async () => {
          const expectedData = {
            paymentReference: Symbol('paymentId'),
            paymentTimestamp: Symbol('createdDate'),
            paymentStatus: PAYMENT_JOURNAL_STATUS_CODES.InProgress
          }

          sendPayment.mockResolvedValueOnce({
            payment_id: expectedData.paymentReference,
            created_date: expectedData.paymentTimestamp,
            state: {},
            payment_provider: 'worldpay',
            _links: { next_url: { href: 'url' }, self: { href: 'self' } }
          })

          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            statusGet: statusAgreedButNotPosted()
          })

          await agreedHandler(request, getMockResponseToolkit())

          expect(salesApi.updatePaymentJournal).toHaveBeenCalledWith('test-id', expectedData)
        })

        it('does not create a new payment journal', async () => {
          sendPayment.mockResolvedValueOnce({
            payment_id: 'pay456',
            created_date: '2024-01-02T10:00:00Z',
            state: {},
            payment_provider: 'worldpay',
            _links: { next_url: { href: 'url' }, self: { href: 'self' } }
          })

          const request = getMockRequest({
            transactionGet: transactionWithCost(),
            statusGet: statusAgreedButNotPosted()
          })

          await agreedHandler(request, getMockResponseToolkit())

          expect(salesApi.createPaymentJournal).not.toHaveBeenCalled()
        })
      })
    })

    describe('return from payment - successful payment', () => {
      beforeEach(() => {
        getPaymentStatus.mockResolvedValueOnce({
          state: { status: 'success', finished: true }
        })
        prepareApiFinalisationPayload.mockResolvedValueOnce({})
        salesApi.finaliseTransaction.mockResolvedValueOnce({
          permissions: [
            {
              referenceNumber: 'REF123',
              issueDate: '2024-01-01',
              startDate: '2024-01-01',
              endDate: '2024-12-31',
              licensee: { obfuscatedDob: '01/01' }
            }
          ]
        })
      })

      it('sets paymentCompleted and finalised status flags', async () => {
        const mockStatusSet = jest.fn(async () => {})
        const request = getMockRequest({
          transactionGet: transactionWithCost({ payment_id: 'pay123' }),
          statusGet: statusPaymentCreated(),
          statusSet: mockStatusSet
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(mockStatusSet).toHaveBeenCalledWith(
          expect.objectContaining({
            [COMPLETION_STATUS.paymentCompleted]: true,
            [COMPLETION_STATUS.finalised]: true
          })
        )
      })

      it('updates payment journal as completed', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithCost({ payment_id: 'pay123' }),
          statusGet: statusPaymentCreated()
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(salesApi.updatePaymentJournal).toHaveBeenCalledWith('test-id', {
          paymentStatus: PAYMENT_JOURNAL_STATUS_CODES.Completed
        })
      })

      it('redirects to order complete', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithCost({ payment_id: 'pay123' }),
          statusGet: statusPaymentCreated()
        })
        const toolkit = getMockResponseToolkit()

        await agreedHandler(request, toolkit)

        expect(toolkit.redirectWithLanguageCode).toHaveBeenCalledWith(ORDER_COMPLETE.uri)
      })
    })

    describe('return from payment - fallback licence', () => {
      const getTestContext = () => {
        const request = getMockRequest({
          transactionGet: transactionWithoutCost(),
          statusGet: jest.fn(async () => ({
            [COMPLETION_STATUS.agreed]: true,
            [COMPLETION_STATUS.posted]: true,
            [COMPLETION_STATUS.finalised]: false
          }))
        })

        const h = getMockResponseToolkit()
        return { request, h }
      }

      it('redirects to the fallback licence page for a recoverable finalisation error', async () => {
        const { request, h } = getTestContext()

        salesApi.finaliseTransaction.mockRejectedValueOnce(
          Object.assign(new Error('Sales API finalisation error'), {
            status: 500,
            body: {
              data: {
                errorCode: TRANSACTION_FINALISATION_ERROR_CODES.FALLBACK_LICENCE
              }
            }
          })
        )

        await agreedHandler(request, h)

        expect(h.redirectWithLanguageCode).toHaveBeenCalledWith(FALLBACK_LICENCE.uri)
      })

      it.each([
        [
          'error.body is null',
          {
            status: 500,
            body: null
          }
        ],
        [
          'error.body.data is null',
          {
            status: 500,
            body: { data: null }
          }
        ],
        [
          'error.body.data.errorCode is null',
          {
            status: 500,
            body: {
              data: { errorCode: null }
            }
          }
        ],
        [
          'errorCode is not FALLBACK_LICENCE',
          {
            status: 500,
            body: {
              data: { errorCode: 'UNRELATED_ERROR' }
            }
          }
        ],
        [
          'error.status is not 500',
          {
            status: 400,
            body: {
              data: { errorCode: TRANSACTION_FINALISATION_ERROR_CODES.FALLBACK_LICENCE }
            }
          }
        ]
      ])('rethrows the finalisation error when %s', async (description, errorProperties) => {
        const { request, h } = getTestContext()

        const error = Object.assign(new Error('Sales API finalisation error'), errorProperties)

        salesApi.finaliseTransaction.mockRejectedValueOnce(error)

        await expect(agreedHandler(request, h)).rejects.toBe(error)
      })

      it('does not redirect when an unexpected finalisation error is thrown', async () => {
        const { request, h } = getTestContext()

        const error = Object.assign(new Error('Sales API finalisation error'), {
          status: 500,
          body: {
            data: { errorCode: 'UNRELATED_ERROR' }
          }
        })
        salesApi.finaliseTransaction.mockRejectedValueOnce(error)

        await agreedHandler(request, h).catch(() => {})

        expect(h.redirectWithLanguageCode).not.toHaveBeenCalled()
      })
    })

    describe('return from payment - cancelled payment', () => {
      beforeEach(() => {
        getPaymentStatus.mockResolvedValueOnce({
          state: {
            status: 'cancelled',
            finished: true,
            code: GOVUK_PAY_ERROR_STATUS_CODES.USER_CANCELLED
          }
        })
      })

      it('sets paymentCancelled status flag', async () => {
        const mockStatusSet = jest.fn(async () => {})
        const request = getMockRequest({
          transactionGet: transactionWithCost({ payment_id: 'pay123' }),
          statusGet: statusPaymentCreated(),
          statusSet: mockStatusSet
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(mockStatusSet).toHaveBeenCalledWith(
          expect.objectContaining({
            [COMPLETION_STATUS.paymentCancelled]: true
          })
        )
      })

      it('updates payment journal as cancelled', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithCost({ payment_id: 'pay123' }),
          statusGet: statusPaymentCreated()
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(salesApi.updatePaymentJournal).toHaveBeenCalledWith('test-id', {
          paymentStatus: PAYMENT_JOURNAL_STATUS_CODES.Cancelled
        })
      })

      it('redirects to payment cancelled page', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithCost({ payment_id: 'pay123' }),
          statusGet: statusPaymentCreated()
        })
        const toolkit = getMockResponseToolkit()

        await agreedHandler(request, toolkit)

        expect(toolkit.redirectWithLanguageCode).toHaveBeenCalledWith(PAYMENT_CANCELLED.uri)
      })
    })

    describe('return from payment - failed payment', () => {
      describe.each([
        ['expired', GOVUK_PAY_ERROR_STATUS_CODES.EXPIRED],
        ['rejected', GOVUK_PAY_ERROR_STATUS_CODES.REJECTED]
      ])('when payment is %s', (_description, code) => {
        beforeEach(() => {
          getPaymentStatus.mockResolvedValueOnce({
            state: { status: 'failed', finished: true, code }
          })
        })

        it('sets paymentFailed status flag', async () => {
          const mockStatusSet = jest.fn(async () => {})
          const request = getMockRequest({
            transactionGet: transactionWithCost({ payment_id: 'pay123' }),
            statusGet: statusPaymentCreated(),
            statusSet: mockStatusSet
          })

          await agreedHandler(request, getMockResponseToolkit())

          expect(mockStatusSet).toHaveBeenCalledWith(
            expect.objectContaining({
              [COMPLETION_STATUS.paymentFailed]: true
            })
          )
        })

        it('updates payment journal as failed', async () => {
          const request = getMockRequest({
            transactionGet: transactionWithCost({ payment_id: 'pay123' }),
            statusGet: statusPaymentCreated()
          })

          await agreedHandler(request, getMockResponseToolkit())

          expect(salesApi.updatePaymentJournal).toHaveBeenCalledWith('test-id', {
            paymentStatus: PAYMENT_JOURNAL_STATUS_CODES.Failed
          })
        })

        it('redirects to payment failed page', async () => {
          const request = getMockRequest({
            transactionGet: transactionWithCost({ payment_id: 'pay123' }),
            statusGet: statusPaymentCreated()
          })
          const toolkit = getMockResponseToolkit()

          await agreedHandler(request, toolkit)

          expect(toolkit.redirectWithLanguageCode).toHaveBeenCalledWith(PAYMENT_FAILED.uri)
        })
      })

      describe('when status is error', () => {
        beforeEach(() => {
          getPaymentStatus.mockResolvedValueOnce({
            state: { status: 'error', finished: true, code: 'P0050' }
          })
        })

        it('sets paymentFailed status flag', async () => {
          const mockStatusSet = jest.fn(async () => {})
          const request = getMockRequest({
            transactionGet: transactionWithCost({ payment_id: 'pay123' }),
            statusGet: statusPaymentCreated(),
            statusSet: mockStatusSet
          })

          await agreedHandler(request, getMockResponseToolkit())

          expect(mockStatusSet).toHaveBeenCalledWith(
            expect.objectContaining({
              [COMPLETION_STATUS.paymentFailed]: true
            })
          )
        })

        it('redirects to payment failed page', async () => {
          const request = getMockRequest({
            transactionGet: transactionWithCost({ payment_id: 'pay123' }),
            statusGet: statusPaymentCreated()
          })
          const toolkit = getMockResponseToolkit()

          await agreedHandler(request, toolkit)

          expect(toolkit.redirectWithLanguageCode).toHaveBeenCalledWith(PAYMENT_FAILED.uri)
        })
      })
    })
  })

  describe('recurring payment flow', () => {
    beforeEach(() => {
      prepareRecurringPaymentAgreement.mockResolvedValueOnce({})
      sendRecurringPayment.mockResolvedValueOnce({ agreement_id: 'agr123' })
      prepareApiTransactionPayload.mockResolvedValueOnce({})
      salesApi.createTransaction.mockResolvedValueOnce({ cost: 100, permissions: [] })
      preparePayment.mockReturnValueOnce({})
      sendPayment.mockResolvedValueOnce({
        payment_id: 'pay123',
        created_date: '2024-01-01',
        state: {},
        payment_provider: 'worldpay',
        _links: { next_url: { href: 'url' }, self: { href: 'self' } }
      })
      salesApi.getPaymentJournal.mockResolvedValueOnce(false)
    })

    it('sends recurring payment agreement', async () => {
      const request = getMockRequest({
        transactionGet: transactionWithCost(),
        statusGet: statusAgreedButNotPosted({ [RECURRING_PAYMENT]: true })
      })

      await agreedHandler(request, getMockResponseToolkit())

      expect(sendRecurringPayment).toHaveBeenCalled()
    })

    it('sets recurringAgreement status flag', async () => {
      const mockStatusSet = jest.fn(async () => {})
      const request = getMockRequest({
        transactionGet: transactionWithCost(),
        statusGet: statusAgreedButNotPosted({ [RECURRING_PAYMENT]: true }),
        statusSet: mockStatusSet
      })

      await agreedHandler(request, getMockResponseToolkit())

      expect(mockStatusSet).toHaveBeenCalledWith(
        expect.objectContaining({
          [COMPLETION_STATUS.recurringAgreement]: true
        })
      )
    })

    it('stores agreement ID in transaction', async () => {
      const mockTransactionSet = jest.fn(async () => {})
      const request = getMockRequest({
        transactionGet: transactionWithCost(),
        transactionSet: mockTransactionSet,
        statusGet: statusAgreedButNotPosted({ [RECURRING_PAYMENT]: true })
      })

      await agreedHandler(request, getMockResponseToolkit())

      expect(mockTransactionSet).toHaveBeenCalledWith(
        expect.objectContaining({
          agreementId: 'agr123'
        })
      )
    })

    it('sends payment with recurring flag', async () => {
      const request = getMockRequest({
        transactionGet: transactionWithCost(),
        statusGet: statusAgreedButNotPosted({ [RECURRING_PAYMENT]: true })
      })

      await agreedHandler(request, getMockResponseToolkit())

      expect(sendPayment).toHaveBeenCalledWith(expect.anything(), true)
    })
  })

  describe('idempotency', () => {
    describe('when already finalised', () => {
      const statusFinalised = () =>
        jest.fn(async () => ({
          [COMPLETION_STATUS.agreed]: true,
          [COMPLETION_STATUS.posted]: true,
          [COMPLETION_STATUS.finalised]: true
        }))

      it('does not call finaliseTransaction', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithoutCost(),
          statusGet: statusFinalised()
        })

        await agreedHandler(request, getMockResponseToolkit())

        expect(salesApi.finaliseTransaction).not.toHaveBeenCalled()
      })

      it('redirects to order complete', async () => {
        const request = getMockRequest({
          transactionGet: transactionWithoutCost(),
          statusGet: statusFinalised()
        })
        const toolkit = getMockResponseToolkit()

        await agreedHandler(request, toolkit)

        expect(toolkit.redirectWithLanguageCode).toHaveBeenCalledWith(ORDER_COMPLETE.uri)
      })
    })
  })

  describe('error handling', () => {
    it('throws error when sales API fails', async () => {
      const request = getMockRequest({
        transactionGet: transactionWithoutCost(),
        statusGet: statusAgreedButNotPosted()
      })
      const h = getMockResponseToolkit()

      prepareApiTransactionPayload.mockResolvedValueOnce({})
      salesApi.createTransaction.mockRejectedValueOnce(new Error('API Error'))

      await expect(agreedHandler(request, h)).rejects.toThrow('API Error')
    })

    it('throws forbidden error when payment is not finished', async () => {
      const request = getMockRequest({
        transactionGet: transactionWithCost({ payment_id: 'pay123' }),
        statusGet: statusPaymentCreated()
      })
      const h = getMockResponseToolkit()

      getPaymentStatus.mockResolvedValueOnce({
        state: { status: 'started', finished: false }
      })

      await expect(agreedHandler(request, h)).rejects.toThrow(Boom.Forbidden)
    })
  })

  describe('missing session data', () => {
    it.each([
      ['transaction is null', null, {}],
      ['status is null', {}, null],
      ['both transaction and status are null', null, null]
    ])('redirects to the controller when %s', async (_, transaction, status) => {
      const h = getMockResponseToolkit()
      const request = getMockRequest({
        transactionGet: async () => transaction,
        statusGet: async () => status
      })
      await agreedHandler(request, h)
      expect(h.redirectWithLanguageCode).toHaveBeenCalledWith(CONTROLLER.uri)
    })
  })
})
