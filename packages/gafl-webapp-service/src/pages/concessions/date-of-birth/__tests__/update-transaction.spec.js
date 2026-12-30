import { DATE_OF_BIRTH } from '../../../../uri.js'
import updateTransaction from '../update-transaction.js'
import { ageConcessionHelper } from '../../../../processors/concession-helper.js'
import { onLengthChange } from '../../../licence-details/licence-length/update-transaction.js'
import * as permissions from '../../../../processors/permissions-helper.js'
import { mockRequest, mockTransaction, mockStatus, mockPage } from '../../../../__mocks__/test-request.js'

jest.mock('../../../../processors/concession-helper.js', () => ({
  ageConcessionHelper: jest.fn()
}))

jest.mock('../../../licence-details/licence-length/update-transaction.js', () => ({
  onLengthChange: jest.fn()
}))

const VALID_PAYLOAD = {
  'date-of-birth-year': '1985',
  'date-of-birth-month': '1',
  'date-of-birth-day': '1'
}

describe('updateTransaction', () => {
  beforeEach(jest.clearAllMocks)

  describe('happy path', () => {
    let request, transaction, page
    let spy
    beforeEach(async () => {
      spy = jest.spyOn(permissions, 'updateExistingPermissions')
      transaction = mockTransaction()
      page = mockPage({ payload: VALID_PAYLOAD, permissions: [{ [DATE_OF_BIRTH.page]: { payload: VALID_PAYLOAD } }] })
      request = mockRequest({ page, transaction })
      await updateTransaction(request)
    })

    it('gets the payload from the page cache', async () => {
      expect(request.cache.mock.results[0].value.helpers.page.getCurrentPermission).toBeCalledWith(DATE_OF_BIRTH.page)
    })

    it('gets the current permission', async () => {
      expect(transaction.getCurrentPermission).toBeCalled()
    })

    it('calls the age concession helper', async () => {
      expect(ageConcessionHelper).toBeCalled()
    })

    it('calls on length change', async () => {
      expect(onLengthChange).toBeCalled()
    })

    it('sets the birth date on the current permission', async () => {
      const [[permission]] = transaction.setCurrentPermission.mock.calls
      expect(permission.licensee.birthDate).toBe('1985-01-01')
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
