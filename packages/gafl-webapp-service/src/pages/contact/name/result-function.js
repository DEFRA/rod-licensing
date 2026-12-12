import { CommonResults, ShowDigitalLicencePages } from '../../../constants.js'
export default async request => {
  const status = await request.cache().helpers.status.getCurrentPermission()
  const permission = await request.cache().helpers.transaction.getCurrentPermission()
  if (status.fromSummary) {
    return (permission.licenceLength === '12M')
      ? ShowDigitalLicencePages.INTERRUPT
      : CommonResults.SUMMARY
  }
  return CommonResults.OK
}
