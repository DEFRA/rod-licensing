import { CONTACT_SUMMARY_SEEN, CommonResults, ShowDigitalLicencePages } from '../../../../constants.js'
import { isPhysical } from '../../../../processors/licence-type-display.js'

export default async request => {
  const status = await request.cache().helpers.status.getCurrentPermission()
  const permission = await request.cache().helpers.transaction.getCurrentPermission()
  const existingPermissions = (await request.cache().helpers.existingPermissions.get())?.permissions

  if (permission.licenceLength === '12M' && existingPermissions?.length) {
    return ShowDigitalLicencePages.INTERRUPT
  }
  if (status.fromSummary === CONTACT_SUMMARY_SEEN) {
    return CommonResults.SUMMARY
  }
  return isPhysical(permission) ? ShowDigitalLicencePages.YES : ShowDigitalLicencePages.NO
}
