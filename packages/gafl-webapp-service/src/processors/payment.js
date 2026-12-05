import { AGREED } from '../uri.js'
import db from 'debug'
import { licenceTypeAndLengthDisplay } from './licence-type-display.js'
import { addLanguageCodeToUri } from '../processors/uri-helper.js'
const debug = db('webapp:payment-processors')

const getDescription = (transaction, request) => {
  if (transaction.permissions.length === 1) {
    return licenceTypeAndLengthDisplay(transaction.permissions[0], request.i18n.getCatalog())
  } else {
    return 'Multiple permits'
  }
}

const getUrl = request => {
  const uri = addLanguageCodeToUri(request, AGREED.uri)
  return new URL(uri, `${request.headers['x-forwarded-proto'] || request.server.info.protocol}:${request.info.host}`)
}

const getLanguage = url => (url.searchParams.get('lang') === 'cy' ? 'cy' : 'en')

const useStormPadlock = () => process.env.CHANNEL === 'telesales' && process.env.USE_STORM_PADLOCK === 'true'

const singleLicenceNonBobo = transaction => {
  return transaction.permissions.length === 1 && transaction.permissions[0].isLicenceForYou
}

const getCardholderDetails = licensee => {
  const details = {
    cardholder_name: `${licensee.firstName} ${licensee.lastName}`,
    billing_address: {
      line1: getAddressLine1(licensee),
      postcode: licensee.postcode,
      city: licensee.town,
      country: licensee.countryCode
    }
  }
  if (licensee.locality) {
    details.billing_address.line2 = licensee.locality
  }
  return details
}

const getAddressLine1 = licensee => (licensee.street ? `${licensee.premises} ${licensee.street}` : `${licensee.premises}`)

/**
 * Create the payload for the payment creation post request
 * @param transaction
 * @param request
 * @returns {{reference: *, delayed_capture: boolean, amount: number, return_url: string, description: string}}
 */
export const preparePayment = (request, transaction) => {
  const result = {
    amount: Math.round(transaction.cost * 100),
    reference: transaction.id,
    description: getDescription(transaction, request),
    delayed_capture: false,
    moto: process.env.CHANNEL === 'telesales'
  }

  if (useStormPadlock()) {
    result.authorisation_mode = 'moto_api'
  } else {
    const url = getUrl(request)

    result.language = getLanguage(url)
    result.return_url = url.href
  }

  if (singleLicenceNonBobo(transaction)) {
    result.email = transaction.permissions[0].licensee.email
    result.prefilled_cardholder_details = getCardholderDetails(transaction.permissions[0].licensee)
  }

  if (transaction.agreementId) {
    result.set_up_agreement = transaction.agreementId
  }

  debug('Creating prepared payment %o', result)
  return result
}

export const prepareRecurringPaymentAgreement = async (request, transaction) => {
  debug('Preparing recurring payment %s', JSON.stringify(transaction, undefined, '\t'))
  // The recurring card payment agreement for your rod fishing licence
  const result = {
    reference: transaction.id,
    description: request.i18n.getCatalog().recurring_payment_description
  }
  debug('Creating prepared recurring payment agreement %o', result)
  return result
}
