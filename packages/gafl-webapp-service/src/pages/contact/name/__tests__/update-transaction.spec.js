import { NAME } from '../../../../uri.js'
import updateTransaction from '../update-transaction.js'
import * as permissions from '../../../../processors/permissions-helper.js'
import { mockRequest, mockTransaction, mockStatus, mockPage } from '../../../../__mocks__/test-request.js'

const VALID_PAYLOAD = {
  'first-name': 'John',
  'last-name': 'Smith'
}

describe('name - updateTransaction', () => {
  beforeEach(jest.clearAllMocks)

  describe('happy path', () => {
    let request, transaction, page
    let spy
    beforeEach(async () => {
      spy = jest.spyOn(permissions, 'updateExistingPermissions')
      transaction = mockTransaction()
      page = mockPage({ payload: VALID_PAYLOAD, permissions: [{ [NAME.page]: { payload: VALID_PAYLOAD } }] })
      request = mockRequest({ page, transaction })
      await updateTransaction(request)
    })

    it('gets the payload from the page cache', async () => {
      expect(request.cache.mock.results[0].value.helpers.page.getCurrentPermission).toBeCalledWith(NAME.page)
    })

    it('gets the current permission', async () => {
      expect(transaction.getCurrentPermission).toBeCalled()
    })

    it('sets the name on the current permission', async () => {
      const [[permission]] = transaction.setCurrentPermission.mock.calls
      expect(permission.licensee).toMatchObject({ firstName: 'John', lastName: 'Smith' })
    })

    it('does not call updateExistingPermissions', async () => {
      expect(spy).toBeCalledTimes(0)
    })
  })

  describe('12M licence, update existing permissions', () => {
    let request, transaction, status
    let spy
    beforeEach(async () => {
      spy = jest.spyOn(permissions, 'updateExistingPermissions')
      transaction = mockTransaction()
      status = mockStatus({ fromSummary: true })
      request = mockRequest({ payload: VALID_PAYLOAD, status, transaction })
      await updateTransaction(request)
    })

    it('calls updateExistingPermissions for a 12M licence', async () => {
      expect(spy).toBeCalledTimes(1)
    })
  })
})
