import { CommonResults, ShowDigitalLicencePages } from '../../../constants.js'
export default async request => {
  const status = await request.cache().helpers.status.getCurrentPermission()
  const permission = await request.cache().helpers.transaction.getCurrentPermission()
  const existingPermissions = (await request.cache().helpers.existingPermissions.get())?.permissions

  // if status.fromSummary is set permissions and permissions should also have been defined, but code defensively
  if (status.fromSummary && permission?.licenceLength === '12M' && existingPermissions?.length) {
    return ShowDigitalLicencePages.INTERRUPT
  }
  return status.fromSummary ? CommonResults.SUMMARY : CommonResults.OK
}
