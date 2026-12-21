import resultFunction, { ageConcessionResults } from '../result-function'
import { CommonResults, ShowDigitalLicencePages } from '../../../../constants.js'

describe('date-of-birth > result-function', () => {
  const mockStatusGet = jest.fn()
  const mockTransactionGet = jest.fn()
  const mockExistingGet = jest.fn()

  const mockRequest = {
    cache: () => ({
      helpers: {
        status: {
          getCurrentPermission: mockStatusGet
        },
        transaction: {
          getCurrentPermission: mockTransactionGet
        },
        existingPermissions: {
          get: mockExistingGet
        }
      }
    })
  }
  describe('default', () => {
    beforeEach(jest.clearAllMocks)

    it('should return ok if fromSummary is false', async () => {
      mockStatusGet.mockImplementationOnce(() => ({ fromSummary: false }))
      const result = await resultFunction(mockRequest)
      expect(result).toBe(CommonResults.OK)
    })
  })

  describe('when fromSummary is true', () => {
    beforeEach(jest.clearAllMocks)

    it('should return interrupt if 12M licence and existing permissions', async () => {
      mockExistingGet.mockImplementationOnce(() => ({ permissions: [1] }))
      mockTransactionGet.mockImplementationOnce(() => ({ licenceLength: '12M' }))
      mockStatusGet.mockImplementationOnce(() => ({ fromSummary: true }))
      const result = await resultFunction(mockRequest)
      expect(result).toBe(ShowDigitalLicencePages.INTERRUPT)
    })

    it.each([
      ['12M licence and no existing permissions', '12M', []],
      ['8D licence and existing permissions', '8D', [1]]
    ])('should return summary for: %s', async (title, licenceLength, permissions) => {
      mockExistingGet.mockImplementationOnce(() => ({ permissions }))
      mockTransactionGet.mockImplementationOnce(() => ({ licenceLength }))
      mockStatusGet.mockImplementationOnce(() => ({ fromSummary: true }))
      const result = await resultFunction(mockRequest)
      expect(result).toBe(CommonResults.SUMMARY)
    })

    it.each([
      ['12M licence and no existing permissions', '12M', []],
      ['8D licence and existing permissions', '8D', [1]]
    ])('should return no licence required for: %s', async (title, licenceLength, permissions) => {
      mockExistingGet.mockImplementationOnce(() => ({ permissions }))
      mockTransactionGet.mockImplementationOnce(() => ({ licenceLength, licensee: { noLicenceRequired: true } }))
      mockStatusGet.mockImplementationOnce(() => ({ fromSummary: true }))
      const result = await resultFunction(mockRequest)
      expect(result).toBe(ageConcessionResults.NO_LICENCE_REQUIRED)
    })
  })
})
