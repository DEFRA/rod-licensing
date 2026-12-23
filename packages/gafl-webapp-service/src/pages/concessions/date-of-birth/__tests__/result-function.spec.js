import resultFunction, { ageConcessionResults } from '../result-function'
import { CommonResults, ShowDigitalLicencePages } from '../../../../constants.js'

describe('date-of-birth > result-function', () => {
  const mockRequest = ({ statusPermission = {}, transactionPermission = { licenceLength: '12M' }, existingPermissions = {} } = {}) => ({
    cache: () => ({
      helpers: {
        status: {
          getCurrentPermission: () => statusPermission
        },
        transaction: {
          getCurrentPermission: () => transactionPermission
        },
        existingPermissions: {
          get: () => existingPermissions
        }
      }
    })
  })

  describe('default', () => {
    beforeEach(jest.clearAllMocks)

    it('should return ok if fromSummary is false', async () => {
      const request = mockRequest({
        statusPermission: { fromSummary: false }
      })
      const result = await resultFunction(request)
      expect(result).toBe(CommonResults.OK)
    })
  })

  describe('when fromSummary is true', () => {
    beforeEach(jest.clearAllMocks)

    it('should return interrupt if 12M licence and existing permissions', async () => {
      const request = mockRequest({
        existingPermissions: { permissions: [1] },
        statusPermission: { fromSummary: true }
      })
      const result = await resultFunction(request)
      expect(result).toBe(ShowDigitalLicencePages.INTERRUPT)
    })

    it.each([
      ['12M licence and no existing permissions', '12M', []],
      ['8D licence and existing permissions', '8D', [1]]
    ])('should return summary for: %s', async (title, licenceLength, permissions) => {
      const request = mockRequest({
        existingPermissions: { permissions },
        transactionPermission: { licenceLength },
        statusPermission: { fromSummary: true }
      })
      const result = await resultFunction(request)
      expect(result).toBe(CommonResults.SUMMARY)
    })

    it.each([
      ['12M licence and no existing permissions', '12M', []],
      ['8D licence and existing permissions', '8D', [1]]
    ])('should return no licence required for: %s', async (title, licenceLength, permissions) => {
      const request = mockRequest({
        existingPermissions: { permissions },
        transactionPermission: { licenceLength, licensee: { noLicenceRequired: true } },
        statusPermission: { fromSummary: true }
      })
      const result = await resultFunction(request)
      expect(result).toBe(ageConcessionResults.NO_LICENCE_REQUIRED)
    })
  })
})
