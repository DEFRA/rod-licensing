import moment from 'moment-timezone'
import { SERVICE_LOCAL_TIME } from '@defra-fish/business-rules-lib'
export const dateDisplayFormat = 'D MMMM YYYY'
export const cacheDateFormat = 'YYYY-MM-DD'

export const advancePurchaseDateMoment = permission =>
  moment.tz(permission.licenceStartDate, cacheDateFormat, SERVICE_LOCAL_TIME).add(permission.licenceStartTime ?? 0, 'hours')

/**
 * Function to convert licence start and end times to standard strings for display in the service
 * @param request
 * @param permission
 * @returns {string}
 */
export const displayStartTime = (request, permission) => {
  const mssgs = request.i18n.getCatalog()
  const startMoment = permission.startDate
    ? moment.utc(permission.startDate, null, request.locale).tz(SERVICE_LOCAL_TIME)
    : advancePurchaseDateMoment(permission)
  const timeComponent = startMoment
    .locale(request.locale)
    .format('h:mma')
    .replace('12:00am', mssgs.licence_start_time_am_text_0)
    .replace('12:00pm', mssgs.licence_start_time_am_text_12)
  return `${timeComponent} ${mssgs.renewal_start_date_expires_5} ${startMoment.format(dateDisplayFormat)}`
}

/**
 * Return an object containing date and time strings with minor adjustments for midday/midnight
 * @param {object} request request data
 * @param {Date} date
 **/
export const endDateTime = (request, date) => {
  const endDate = moment.utc(date, null, request.locale).tz(SERVICE_LOCAL_TIME)
  return {
    time: endDate
      .format('h:mma')
      .replace('12:00am', () => {
        endDate.subtract(1, 'days')
        return '11:59pm'
      })
      .replace('12:00pm', '12:00pm (midday)'),
    date: endDate.format(dateDisplayFormat)
  }
}

/**
 * Function to return a standard end
 * @param {object} request request data
 * @param {string} theDate IS8601 date string
 * @returns {`${*} on ${*}`|`${*} ${*} ${*}`}
 */
const endMomentStr = (request, theDate) => {
  const mssgs = request.i18n.getCatalog()
  const { date, time } = endDateTime(request, theDate)
  return `${time} ${mssgs.renewal_start_date_expires_5} ${date}`
}

// For renewals
export const displayExpiryDate = (request, permission) => endMomentStr(request, permission.renewedEndDate)
export const displayEndTime = (request, permission) => endMomentStr(request, permission.endDate)
