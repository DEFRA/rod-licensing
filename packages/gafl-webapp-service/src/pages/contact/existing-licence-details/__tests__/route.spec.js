import { getData } from '../route.js'
import { nextPage } from '../../../../routes/next-page.js'
import pageRoute from '../../../../routes/page-route.js'
import { CONCESSION } from '../../../../processors/mapping-constants.js'
jest.mock('../../../../routes/page-route.js')

const getMessages = () => ({
  age_junior_concession: 'age_junior_concession',
  age_junior: 'age_junior',
  age_senior_concession: 'age_senior_concession',
  age_senior: 'age_senior'
})
const createPermission = (referenceNumber) => {
  const date = new Date()
  return {
    referenceNumber,
    startDate: new Date().toUTCString(),
    endDate: new Date(date.getFullYear() + 1).toUTCString(),
    licensee: {
      firstName: 'FirstName',
      lastName: 'LastName'
    }
  }
}

const getSampleRequest = (existingPermissions = {}, currentPermission = {}, params = {}) => ({
  params,
  cache: () => ({
    helpers: {
      transaction: {
        getCurrentPermission: () => currentPermission
      },
      existingPermissions: {
        get: () => existingPermissions
      }
    }
  }),
  i18n: {
    getCatalog: () => getMessages()
  },
  locale: 'en-GB'
})

describe('Existing licence page', () => {
  describe('default', () => {
    it('should call the pageRoute with existing-licence-details, /buy/existing-licence-details, null, nextPage and getData', async () => {
      expect(pageRoute).toBeCalledWith('existing-licence-details', '/buy/existing-licence-details/{referenceNumber?}', null, nextPage, getData)
    })
  })

  describe('getData', () => {
    it.each([
      ['with undefined permissions', undefined],
      ['with empty permissions', {}],
      ['with zero permissions', { permissions: [] }],
      ['with single permission', { permissions: [createPermission('1234')] }]
    ])('returns a data structure containing correct elements: %s', async (title, existing) => {
      const result = await getData(getSampleRequest(existing, {}))
      expect(result).toMatchObject({
        startTimeString: expect.any(String),
        endTimeString: expect.any(String),
        ageConcessionText: '',
        licenceTypeStr: ''
      })
    })
    it.each([
      // no reference number param return first record
      ['with no reference number parameter', { permissions: [createPermission('0001'), createPermission('0002')] }, undefined, '0001'],
      // unknown reference number, return blank record
      ['with unknown reference number', { permissions: [createPermission('0001'), createPermission('0002')] }, '0099', null],
      // multiple records, ensure second record returned
      ['multiple permissions', { permissions: [createPermission('0001'), createPermission('0002'), createPermission('0003')] }, '0002', '0002']
    ])('returns the correct permission: %s', async (title, existing, queryRef, expectedRef) => {
      const result = await getData(getSampleRequest(existing, {}, { referenceNumber: queryRef }))
      expect(result).toMatchObject(
        {
          permission: expect.objectContaining({ referenceNumber: expectedRef })
        })
    })
    it('processes senior concession permissions', async () => {
      const i18n = getMessages()
      const matchRef = '0001'
      const existing = {
        permissions: [
          { concessions: [{ type: CONCESSION.SENIOR }], ...createPermission('0001') }
        ]
      }
      const result = await getData(getSampleRequest(existing, {}, { referenceNumber: matchRef }))
      expect(result).toMatchObject(
        {
          permission: expect.objectContaining({
            referenceNumber: matchRef
          }),
          ageConcessionText: i18n.age_senior_concession
        })
    })
    it('processes junior concession permissions', async () => {
      const i18n = getMessages()
      const matchRef = '0001'
      const existing = {
        permissions: [
          { concessions: [{ type: CONCESSION.JUNIOR }], ...createPermission('0001') }
        ]
      }
      const result = await getData(getSampleRequest(existing, {}, { referenceNumber: matchRef }))
      expect(result).toMatchObject(
        {
          permission: expect.objectContaining({
            referenceNumber: matchRef
          }),
          ageConcessionText: i18n.age_junior_concession
        })
    })
  })
})
