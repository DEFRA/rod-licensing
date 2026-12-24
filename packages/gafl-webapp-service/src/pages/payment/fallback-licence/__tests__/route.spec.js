import { getData } from '../route.js'
import { NEW_TRANSACTION } from '../../../../uri.js'
import { displayStartTime, displayEndTime, advancePurchaseDateMoment } from '../../../../processors/date-and-time-display.js'
import { calculateFallbackEndDate } from '../../../../processors/fallback-licence-dates.js'
import { licenceToStart } from '../../../licence-details/licence-to-start/update-transaction.js'
import { displayPrice } from '../../../../processors/price-display.js'
import { isRecurringPayment } from '../../../../processors/recurring-pay-helper.js'
import { addLanguageCodeToUri } from '../../../../processors/uri-helper.js'

jest.mock('../../../../processors/price-display.js')
jest.mock('../../../../processors/date-and-time-display.js')
jest.mock('../../../../processors/recurring-pay-helper.js')
jest.mock('../../../../processors/uri-helper.js')
jest.mock('../../../../processors/fallback-licence-dates.js')

const getSamplePermission = ({
  firstName = 'Happy',
  lastName = 'Angler',
  postalFulfilment = false,
  startDate,
  licenceToStart: startSelection
} = {}) => ({
  startDate,
  licenceToStart: startSelection,
  licensee: {
    firstName,
    lastName,
    postalFulfilment
  }
})

const getSampleTransaction = ({ cost = 25, finalisationTimestamp } = {}) => ({
  cost,
  finalisationTimestamp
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

    advancePurchaseDateMoment.mockReturnValue({
      toISOString: () => '2026-12-27T00:00:00.000Z'
    })

    calculateFallbackEndDate.mockReturnValue('2027-12-26T23:59:59.999Z')

    displayPrice.mockReturnValue('£25')
    displayStartTime.mockReturnValue('9:00am on 17 December 2026')
    displayEndTime.mockReturnValue('11:59pm on 16 December 2027')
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

  it('preserves an existing licence start date instead of recalculating it', async () => {
    const startDate = '2026-12-24T09:00:00.000Z'

    const permission = getSamplePermission({
      startDate,
      licenceToStart: licenceToStart.AFTER_PAYMENT
    })

    const transaction = getSampleTransaction({
      finalisationTimestamp: '2026-12-23T18:00:00.000Z'
    })

    const request = getSampleRequest({ permission, transaction })

    await getData(request)

    expect(displayStartTime).toHaveBeenCalledWith(request, expect.objectContaining({ startDate }))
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

  it('preserves the selected start date for advance-purchase licences', async () => {
    const permission = getSamplePermission({
      licenceToStart: licenceToStart.ANOTHER_DATE
    })

    const transaction = getSampleTransaction({
      finalisationTimestamp: '2026-12-23T18:00:00.000Z'
    })

    const request = getSampleRequest({ permission, transaction })

    await getData(request)

    expect(displayStartTime).toHaveBeenCalledWith(
      request,
      expect.objectContaining({
        startDate: undefined,
        licenceToStart: licenceToStart.ANOTHER_DATE
      })
    )
  })

  it('calculates the licence start date 30 minutes after finalisation for after-payment licences', async () => {
    const permission = getSamplePermission({
      licenceToStart: licenceToStart.AFTER_PAYMENT
    })

    const transaction = getSampleTransaction({
      finalisationTimestamp: '2026-12-23T18:00:00.000Z'
    })

    const request = getSampleRequest({ permission, transaction })

    await getData(request)

    expect(displayStartTime).toHaveBeenCalledWith(
      request,
      expect.objectContaining({
        startDate: '2026-12-23T18:30:00.000Z'
      })
    )
  })

  it('uses the same licence start date when the fallback page is requested again', async () => {
    const permission = getSamplePermission({
      licenceToStart: licenceToStart.AFTER_PAYMENT
    })

    const transaction = getSampleTransaction({
      finalisationTimestamp: '2026-12-23T18:00:00.000Z'
    })

    const request = getSampleRequest({ permission, transaction })

    await getData(request)
    await getData(request)

    expect(displayStartTime).toHaveBeenNthCalledWith(
      2,
      request,
      expect.objectContaining({
        startDate: '2026-12-23T18:30:00.000Z'
      })
    )
  })

  it('formats the licence start date using displayStartTime', async () => {
    const permission = getSamplePermission()
    const request = getSampleRequest({ permission })

    await getData(request)

    expect(displayStartTime).toHaveBeenCalledWith(request, permission)
  })

  it('calculates the expiry date from the after-payment licence start date', async () => {
    const permission = getSamplePermission({
      licenceToStart: licenceToStart.AFTER_PAYMENT
    })

    const transaction = getSampleTransaction({
      finalisationTimestamp: '2026-12-23T18:00:00.000Z'
    })

    const request = getSampleRequest({ permission, transaction })

    await getData(request)

    expect(calculateFallbackEndDate).toHaveBeenCalledWith(permission, '2026-12-23T18:30:00.000Z')
  })

  it('calculates the expiry date from the selected advance-purchase start date', async () => {
    const permission = getSamplePermission({
      licenceToStart: licenceToStart.ANOTHER_DATE
    })

    const transaction = getSampleTransaction({
      finalisationTimestamp: '2026-12-23T18:00:00.000Z'
    })

    const request = getSampleRequest({ permission, transaction })

    await getData(request)

    expect(calculateFallbackEndDate).toHaveBeenCalledWith(permission, '2026-12-27T00:00:00.000Z')
  })

  it('formats the licence expiry date using displayEndTime', async () => {
    const permission = getSamplePermission()
    const request = getSampleRequest({ permission })

    await getData(request)

    expect(displayEndTime).toHaveBeenCalledWith(
      request,
      expect.objectContaining({
        endDate: '2027-12-26T23:59:59.999Z'
      })
    )
  })

  it('returns the formatted licence start date', async () => {
    const request = getSampleRequest()

    const result = await getData(request)

    expect(result.licenceStartDate).toBe('9:00am on 17 December 2026')
  })

  it('returns the formatted licence expiry date', async () => {
    const request = getSampleRequest()

    const result = await getData(request)

    expect(result.licenceExpiryDate).toBe('11:59pm on 16 December 2027')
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
