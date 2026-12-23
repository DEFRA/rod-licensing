import { updateExistingPermissions } from '../permissions-helper.js'
import * as lds from '../../services/licence-details/licence-details-service.js'

const mockRequest = () => ({
  cache: () => ({
    helpers: {
      existingPermissions: {
        set: jest.fn()
      }
    }
  })
})

const licenseeHelper = ({
  firstName = 'FirstName',
  lastName = 'LastName',
  birthDate = '01/01/2000',
  premises = '10, Downing Street',
  postcode = 'SW1 1AA',
  ...rest
} = {}) => ({
  firstName,
  lastName,
  birthDate,
  premises,
  postcode,
  ...rest
})

describe('permissions-helper', () => {
  it('should call licenceDetailsService', async () => {
    const spy = jest.spyOn(lds, 'licenceDetailsService')
    const existingPermissions = Symbol('existingPermissions')
    spy.mockResolvedValueOnce(existingPermissions)
    const licensee = licenseeHelper()
    const request = mockRequest()
    await updateExistingPermissions(request, licensee)
    expect(spy).toHaveBeenCalledWith(licensee)
  })
})
