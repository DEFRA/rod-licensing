import { FALLBACK_LICENCE, NEW_TRANSACTION } from '../../../uri.js'
import pageRoute from '../../../routes/page-route.js'
import { nextPage } from '../../../routes/next-page.js'
import { FEEDBACK_URI_DEFAULT } from '../../../constants.js'
import { addLanguageCodeToUri } from '../../../processors/uri-helper.js'
import { displayPrice } from '../../../processors/price-display.js'
import { displayStartTime, displayEndTime } from '../../../processors/date-and-time-display.js'
import { isRecurringPayment } from '../../../processors/recurring-pay-helper.js'

export const getData = async request => {
  const transaction = await request.cache().helpers.transaction.get()
  const permission = await request.cache().helpers.transaction.getCurrentPermission()
  const mssgs = request.i18n.getCatalog()

  return {
    paymentAmount: displayPrice(transaction.cost, mssgs),
    customerName: `${permission.licensee.firstName} ${permission.licensee.lastName}`,
    licenceStartDate: displayStartTime(request, permission),
    licenceExpiryDate: displayEndTime(request, permission),
    postalLicence: permission.licensee.postalFulfilment,
    recurringPayment: isRecurringPayment(transaction),
    uri: {
      new: addLanguageCodeToUri(request, NEW_TRANSACTION.uri),
      feedback: process.env.FEEDBACK_URI || FEEDBACK_URI_DEFAULT
    }
  }
}

export default pageRoute(FALLBACK_LICENCE.page, FALLBACK_LICENCE.uri, null, nextPage, getData)
