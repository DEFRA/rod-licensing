import pageRoute from '../../../routes/page-route.js'
import { EXISTING_LICENCE_DETAILS } from '../../../uri.js'
import { nextPage } from '../../../routes/next-page.js'
import { displayStartTime, displayEndTime } from '../../../processors/date-and-time-display.js'
import { licenceTypeDisplay, licenceSummaryRows } from '../../../processors/licence-type-display.js'
import * as concessionHelper from '../../../processors/concession-helper.js'

const getAgeConcessionText = (permission, catalog) => {
  if (concessionHelper.hasSenior(permission)) {
    return catalog.age_senior_concession
  }
  if (concessionHelper.hasJunior(permission)) {
    return catalog.age_junior_concession
  }
  return ''
}

export const getData = async request => {
  const referenceNumber = request.params?.referenceNumber
  const permissions = (await request.cache().helpers.existingPermissions.get()).permissions
  const permission = referenceNumber
    ? permissions.find((p) => p.referenceNumber === referenceNumber)
    : permissions?.[0]
  if (!permission) {
    // redirect ??
    return ({
      permission: { referenceNumber: undefined },
      startTimeString: '',
      endTimeString: '',
      disabled: undefined,
      ageConcession: undefined,
      ageConcessionText: '',
      licenceTypeStr: '',
      licenceSummaryRows: []
    })
  }
  // existing permission not quite same as current permission
  permission.licenceType = permission.permit?.permitSubtype?.label || ''
  permission.numberOfRods = permission.permit?.numberOfRods || 0

  console.log('Licence Details:', JSON.stringify(permission))
  const startTimeString = displayStartTime(request, permission)
  const endTimeString = displayEndTime(request, permission)
  const catalog = request.i18n.getCatalog()
  const data = {
    permission,
    startTimeString,
    endTimeString,
    disabled: concessionHelper.hasDisabled(permission),
    ageConcession: concessionHelper.getAgeConcession(permission),
    ageConcessionText: getAgeConcessionText(permission, catalog),
    licenceTypeStr: licenceTypeDisplay(permission, catalog)
  }
  data.licenceSummaryRows = licenceSummaryRows(catalog, data)
  return data
}

export default pageRoute(EXISTING_LICENCE_DETAILS.page, EXISTING_LICENCE_DETAILS.uri, null, nextPage, getData)
