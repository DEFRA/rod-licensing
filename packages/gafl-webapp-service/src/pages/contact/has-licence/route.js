import { HAS_LICENCE, LICENCE_FULFILMENT, EXISTING_LICENCE_BASE } from '../../../uri.js'
import pageRoute from '../../../routes/page-route.js'
import { nextPage } from '../../../routes/next-page.js'
import GetDataRedirect from '../../../handlers/get-data-redirect.js'
import { endDateTime } from '../../../processors/date-and-time-display.js'
import { licenceTypeDisplay } from '../../../processors/licence-type-display.js'
import { getAgeConcession } from '../../../processors/concession-helper.js'

const TWELVE_MONTHS = 12

export const getData = async request => {
  const mssgs = request.i18n.getCatalog()
  const existingPermissions = await request.cache().helpers.existingPermissions.get()
  const permission = await request.cache().helpers.transaction.getCurrentPermission()

  // filter and sort licences
  const licences = existingPermissions?.permissions?.length
    ? existingPermissions.permissions
      .filter(licence => licence.permit.durationMagnitude === TWELVE_MONTHS)
      .sort((a, b) => {
        if (a.permit.permitSubtype.description === b.permit.permitSubtype.description) {
          return b.permit.numberOfRods - a.permit.numberOfRods
        }
        return a.permit.permitSubtype.description === 'S' ? -1 : 1
      })
      // transform as existingPermission data not same as current permission
      .map(licence => ({
        ...licence,
        licenceType: licence.permit?.permitSubtype?.label || '',
        numberOfRods: licence.permit?.numberOfRods || 0
      }))
      .map(licence => {
        const licenceDetails = permission.isLicenceForYou
          ? `${EXISTING_LICENCE_BASE.uri}/${licence?.referenceNumber || ''}`
          : null

        const data = {
          ...licence,
          duration: mssgs.licence_type_12m,
          ends: endDateTime(request, licence.endDate),
          isSalmon: licence.permit.permitSubtype.description === 'S',
          uri: {
            licenceDetails
          }
        }
        return {
          ...data,
          row: [
            { html: licenceTypeDisplay(licence, mssgs) },
            { html: data.duration },
            { html: `${data.ends.time}<br/>${data.ends.date}` },
            {
              html: data.uri?.licenceDetails
                ? `<a href="${data.uri.licenceDetails}">${mssgs.interrupt_view_licence_details}</a>`
                : ''
            }
          ]
        }
      })
    : []

  /*
    redirect to fulfilment if:
     * no existing permissions
     * licence being applied for is not 12M or junior/senior
   */
  if ((!licences.length) || permission.licenceLength !== '12M' || getAgeConcession(permission)) {
    throw new GetDataRedirect(LICENCE_FULFILMENT.uri)
  }
  return {
    name: `${permission.licensee.firstName} ${permission.licensee.lastName}`,
    isLicenceForYou: permission.isLicenceForYou,
    licences,
    rows: licences.map(l => l.row),
    notifySalmon: licences[0].isSalmon
  }
}

export default pageRoute(HAS_LICENCE.page, HAS_LICENCE.uri, null, nextPage, getData)
