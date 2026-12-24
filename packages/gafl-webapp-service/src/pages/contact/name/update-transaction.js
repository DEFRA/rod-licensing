import { NAME } from '../../../uri.js'
import { updateExistingPermissions } from '../../../processors/permissions-helper.js'
/**
 * Transfer the validate page object
 * @param request
 * @returns {Promise<void>}
 */
export default async request => {
  const { payload } = await request.cache().helpers.page.getCurrentPermission(NAME.page)
  const { licensee, licenceLength } = await request.cache().helpers.transaction.getCurrentPermission()
  const status = await request.cache().helpers.status.getCurrentPermission()
  licensee.firstName = payload['first-name']
  licensee.lastName = payload['last-name']

  await request.cache().helpers.transaction.setCurrentPermission({ licensee })
  if (status.fromSummary && licenceLength === '12M') {
    await updateExistingPermissions(request, licensee)
  }
}
