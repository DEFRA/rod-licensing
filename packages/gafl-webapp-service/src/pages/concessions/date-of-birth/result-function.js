import { CommonResults, ShowDigitalLicencePages } from '../../../constants.js'

export const ageConcessionResults = {
  NO_LICENCE_REQUIRED: 'no-licence-required',
  JUNIOR: 'junior',
  SENIOR: 'senior',
  ADULT: 'adult'
}

export default async request => {
  const permission = await request.cache().helpers.transaction.getCurrentPermission()
  const permissions = (await request.cache().helpers.existingPermissions.get())?.permissions
  const status = await request.cache().helpers.status.getCurrentPermission()

  // conditional chaining for defence...
  if (permission?.licensee?.noLicenceRequired) {
    return ageConcessionResults.NO_LICENCE_REQUIRED
  }
  if (status.fromSummary && permission?.licenceLength === '12M' && permissions?.length) {
    return ShowDigitalLicencePages.INTERRUPT
  }
  return status.fromSummary ? CommonResults.SUMMARY : CommonResults.OK
}
