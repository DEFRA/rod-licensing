import { getData } from '../route.js'
import { NEW_TRANSACTION } from '../../../../uri.js'
import { displayPrice } from '../../../../processors/price-display.js'
import { isRecurringPayment } from '../../../../processors/recurring-pay-helper.js'
import { addLanguageCodeToUri } from '../../../../processors/uri-helper.js'

jest.mock('../../../../processors/price-display.js')
jest.mock('../../../../processors/recurring-pay-helper.js')
jest.mock('../../../../processors/uri-helper.js')

const getSamplePermission = ({ firstName = 'Happy', lastName = 'Angler', postalFulfilment = false } = {}) => ({
  licensee: {
    firstName,
    lastName,
    postalFulfilment
  }
})

const getSampleTransaction = ({ cost = 25 } = {}) => ({
  cost
})

const getSampleRequest = ({ permission = getSamplePermission(), transaction = getSampleTransaction() } = {}) => ({
  cache: () => ({
    helpers: {
      transaction: {
        get: async () => transaction,
        getCurrentPermission: async () => permission
      }
    }
  }),
  i18n: {
    getCatalog: () => ({
      pound: '£',
      free: 'Free'
    })
  }
})

describe('The fallback licence page handler', () => {
  beforeEach(() => {
    jest.resetAllMocks()

    displayPrice.mockReturnValue('£25')
    isRecurringPayment.mockReturnValue(false)
    addLanguageCodeToUri.mockImplementation((request, uri) => `/en${uri}`)
  })

  it('formats the transaction cost using displayPrice', async () => {
    const request = getSampleRequest({
      transaction: getSampleTransaction({ cost: 30 })
    })

    await getData(request)

    expect(displayPrice).toHaveBeenCalledWith(30, request.i18n.getCatalog())
  })

  it('returns the formatted payment amount', async () => {
    const request = getSampleRequest()

    const result = await getData(request)

    expect(result.paymentAmount).toBe('£25')
  })

  it('returns the full name of the licence holder', async () => {
    const request = getSampleRequest({
      permission: getSamplePermission({
        firstName: 'Jane',
        lastName: 'Smith'
      })
    })

    const result = await getData(request)

    expect(result.customerName).toBe('Jane Smith')
  })

  it.each([
    { description: 'postal licence', postalFulfilment: true },
    { description: 'digital licence', postalFulfilment: false }
  ])('returns the correct fulfilment flag for a description', async ({ postalFulfilment }) => {
    const request = getSampleRequest({
      permission: getSamplePermission({ postalFulfilment })
    })

    const result = await getData(request)

    expect(result.postalLicence).toBe(postalFulfilment)
  })

  it.each([
    { description: 'recurring payment', recurringPayment: true },
    { description: 'non-recurring payment', recurringPayment: false }
  ])('returns the correct recurring payment flag for a description', async ({ recurringPayment }) => {
    isRecurringPayment.mockReturnValue(recurringPayment)

    const request = getSampleRequest()

    const result = await getData(request)

    expect(result.recurringPayment).toBe(recurringPayment)
  })

  it('checks recurring payment status using the transaction', async () => {
    const transaction = getSampleTransaction()
    const request = getSampleRequest({ transaction })

    await getData(request)

    expect(isRecurringPayment).toHaveBeenCalledWith(transaction)
  })

  it('returns the language aware new transaction url', async () => {
    const request = getSampleRequest()

    const result = await getData(request)

    expect(result.uri.new).toBe(`/en${NEW_TRANSACTION.uri}`)
  })

  it('uses the language helper for the new transaction url', async () => {
    const request = getSampleRequest()

    await getData(request)

    expect(addLanguageCodeToUri).toHaveBeenCalledWith(request, NEW_TRANSACTION.uri)
  })

  it('returns the configured feedback url', async () => {
    const request = getSampleRequest()
    const originalFeedbackUri = process.env.FEEDBACK_URI
    process.env.FEEDBACK_URI = 'http://give-us-a-stinker/feedback'

    try {
      const result = await getData(request)

      expect(result.uri.feedback).toBe('http://give-us-a-stinker/feedback')
    } finally {
      if (originalFeedbackUri === undefined) {
        delete process.env.FEEDBACK_URI
      } else {
        process.env.FEEDBACK_URI = originalFeedbackUri
      }
    }
  })
})
