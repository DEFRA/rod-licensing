import newSessionHandler from '../new-session-handler.js'
import { CONTROLLER } from '../../uri.js'

describe('New session handler', () => {
  const getMockRequest = mockStatus => ({
    cache: () => ({
      initialize: () => ({}),
      helpers: {
        status: {
          get: async () => mockStatus
        }
      }
    })
  })

  const getRequestToolkit = () => ({
    redirectWithLanguageCode: jest.fn()
  })

  it('redirects to the controller uri', async () => {
    const mockRequest = getMockRequest()
    const mockRequestToolkit = getRequestToolkit()

    await newSessionHandler(mockRequest, mockRequestToolkit)
    expect(mockRequestToolkit.redirectWithLanguageCode).toHaveBeenCalledWith(CONTROLLER.uri)
  })
})
