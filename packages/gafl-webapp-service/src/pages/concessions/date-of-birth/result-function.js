import { CommonResults, ShowDigitalLicencePages } from '../../../constants.js'

export const ageConcessionResults = {
  NO_LICENCE_REQUIRED: 'no-licence-required',
  JUNIOR: 'junior',
  SENIOR: 'senior',
  ADULT: 'adult'
}

export default async request => {
  const permission = await request.cache().helpers.transaction.getCurrentPermission()
  const status = await request.cache().helpers.status.getCurrentPermission()
  const existingPermissions = (await request.cache().helpers.existingPermissions.get())?.permissions

  // conditional chaining for defence...
  if (permission?.licensee?.noLicenceRequired) {
    return ageConcessionResults.NO_LICENCE_REQUIRED
  }
  if (status.fromSummary && permission?.licenceLength === '12M' && existingPermissions?.length) {
    return ShowDigitalLicencePages.INTERRUPT
  }
  return status.fromSummary ? CommonResults.SUMMARY : CommonResults.OK
}
