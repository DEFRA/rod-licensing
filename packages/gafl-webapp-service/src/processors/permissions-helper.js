import { licenceDetailsService } from '../services/licence-details/licence-details-service.js'

export const updateExistingPermissions = async (request, licensee) => {
  const { firstName, lastName, birthDate, premises, postcode } = licensee
  const existingPermissions = await licenceDetailsService({ firstName, lastName, birthDate, premises, postcode })
  await request.cache().helpers.existingPermissions.set({ permissions: existingPermissions })
}
