import resultFunction from '../result-function'
import { CONTACT_SUMMARY_SEEN, CommonResults, ShowDigitalLicencePages } from '../../../../../constants.js'
import { isPhysical } from '../../../../../processors/licence-type-display.js'

jest.mock('../../../../../processors/licence-type-display.js')

describe('contact > address > select > result-function', () => {
  const getMockRequest = ({ statusPermission = {}, transactionPermission = { licenceLength: '12M' }, permissions = {} } = {}) => ({
    cache: () => ({
      helpers: {
        status: {
          getCurrentPermission: () => statusPermission
        },
        transaction: {
          getCurrentPermission: () => transactionPermission
        },
        existingPermissions: {
          get: () => permissions
        }
      }
    })
  })

  describe('default', () => {
    beforeEach(jest.clearAllMocks)

    it.each([
      ['12M licence, no existing permissions', '12M', [], ShowDigitalLicencePages.NO],
      ['12M licence, existing permission', '12M', [1], ShowDigitalLicencePages.INTERRUPT],
      ['non-12M licence, existing permission', '8D', [1], ShowDigitalLicencePages.NO]
    ])('should return the correct result for: %s', async (title, licenceLength, permissions, expected) => {
      const request = getMockRequest({
        permissions: { permissions },
        transactionPermission: { licenceLength }
      })
      const result = await resultFunction(request)
      expect(result).toBe(expected)
    })

    it('should return CommonResults.SUMMARY if fromSummary is set to CONTACT_SUMMARY_SEEN', async () => {
      const request = getMockRequest({
        statusPermission: { fromSummary: CONTACT_SUMMARY_SEEN }
      })
      const result = await resultFunction(request)
      expect(result).toBe(CommonResults.SUMMARY)
    })

    it('should return ShowDigitalLicencePages.YES if fromSummary is not set to CONTACT_SUMMARY_SEEN and the permit is physical', async () => {
      isPhysical.mockReturnValueOnce(true)
      const result = await resultFunction(getMockRequest())
      expect(result).toBe(ShowDigitalLicencePages.YES)
    })

    it('should return ShowDigitalLicencePages.NO if fromSummary is not set to CONTACT_SUMMARY_SEEN and the permit is not physical', async () => {
      isPhysical.mockReturnValueOnce(false)
      const result = await resultFunction(getMockRequest())
      expect(result).toBe(ShowDigitalLicencePages.NO)
    })
  })
})
