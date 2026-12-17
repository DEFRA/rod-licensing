import { getData } from '../route.js'
import { nextPage } from '../../../../routes/next-page.js'
import pageRoute from '../../../../routes/page-route.js'
import { CONCESSION } from '../../../../processors/mapping-constants.js'
import { licenceTypeDisplay } from '../../../../processors/licence-type-display.js'
import { displayStartTime, displayEndTime } from '../../../../processors/date-and-time-display.js'
import * as concessionHelper from '../../../../processors/concession-helper.js'

jest.mock('../../../../routes/page-route.js')
jest.mock('../../../../processors/licence-type-display.js')

jest.mock('../../../../processors/licence-type-display.js', () => ({
  ...jest.requireActual('../../../../processors/licence-type-display.js'),
  licenceTypeDisplay: jest.fn()
}))

jest.mock('../../../../processors/date-and-time-display.js', () => ({
  ...jest.requireActual('../../../../processors/date-and-time-display.js'),
  displayStartTime: jest.fn(() => 'start'),
  displayEndTime: jest.fn(() => 'end')
}))

const getMessages = () => ({
  age_junior_concession: 'age_junior_concession',
  age_junior: 'age_junior',
  age_senior_concession: 'age_senior_concession',
  age_senior: 'age_senior',
  renewal_start_date_expires_4: ' on ',
  renewal_start_date_expires_5: ' on '
})

const createPermission = (referenceNumber, permit) => {
  const date = new Date()
  return {
    referenceNumber,
    startDate: new Date().toUTCString(),
    endDate: new Date(date.getFullYear() + 1).toUTCString(),
    licensee: {
      firstName: 'FirstName',
      lastName: 'LastName'
    },
    permit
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
      expect(pageRoute).toBeCalledWith(
        'existing-licence-details',
        '/buy/existing-licence-details/{referenceNumber?}',
        null,
        nextPage,
        getData
      )
    })
  })

  describe('getData', () => {
    it.each([
      ['with undefined permissions', undefined],
      ['with empty permissions', {}],
      ['with zero permissions', { permissions: [] }],
      ['with single permission', { permissions: [createPermission('1234')] }]
    ])('returns a data structure containing correct elements: %s', async (title, existing) => {
      const test = Symbol('test')
      licenceTypeDisplay.mockReturnValue(test)
      const result = await getData(getSampleRequest(existing, {}))
      expect(result).toMatchObject({
        startTimeString: expect.any(String),
        endTimeString: expect.any(String),
        disabled: undefined,
        ageConcession: undefined,
        ageConcessionText: '',
        licenceTypeStr: test
      })
    })
    it.each([
      // no reference number param return first record
      ['with no reference number parameter', { permissions: [createPermission('0001'), createPermission('0002')] }, undefined, '0001'],
      // unknown reference number, return blank record
      ['with unknown reference number', { permissions: [createPermission('0001'), createPermission('0002')] }, '0099', null],
      // multiple records, ensure second record returned
      [
        'multiple permissions',
        { permissions: [createPermission('0001'), createPermission('0002'), createPermission('0003')] },
        '0002',
        '0002'
      ]
    ])('returns the correct permission: %s', async (title, existing, queryRef, expectedRef) => {
      const result = await getData(getSampleRequest(existing, {}, { referenceNumber: queryRef }))
      expect(result).toMatchObject({
        permission: expect.objectContaining({ referenceNumber: expectedRef })
      })
    })
    it.each([
      ['values from permit', [createPermission('0001', { permitSubtype: { label: 'test' }, numberOfRods: 3 })], 'test', 3],
      ['default values', [createPermission('0001', {})], '', 0]
    ])('sets licence type and number of rods: %s', async (title, existing, licenceType, numberOfRods) => {
      const result = await getData(getSampleRequest({ permissions: existing }, {}, { referenceNumber: '0001' }))
      expect(result).toMatchObject({
        permission: expect.objectContaining({ numberOfRods, licenceType })
      })
    })
    describe('concession checks', () => {
      beforeEach(jest.resetAllMocks)
      afterEach(jest.restoreAllMocks)
      it('passes permission to hasDisabled helper', async () => {
        const existingPermission = createPermission('0001')
        jest.spyOn(concessionHelper, 'hasDisabled')
        await getData(getSampleRequest({ permissions: [existingPermission] }))
        expect(concessionHelper.hasDisabled).toHaveBeenCalledWith(existingPermission)
      })
      it('passes permission to hasSenior helper', async () => {
        const existingPermission = createPermission('0001')
        jest.spyOn(concessionHelper, 'hasSenior')
        await getData(getSampleRequest({ permissions: [existingPermission] }))
        expect(concessionHelper.hasSenior).toHaveBeenCalledWith(existingPermission)
      })
      it('passes permission to hasJunior helper', async () => {
        const existingPermission = createPermission('0001')
        jest.spyOn(concessionHelper, 'hasJunior')
        await getData(getSampleRequest({ permissions: [existingPermission] }))
        expect(concessionHelper.hasJunior).toHaveBeenCalledWith(existingPermission)
      })

      it('processes senior concession permissions', async () => {
        const i18n = getMessages()
        const matchRef = '0001'
        const concession = { type: CONCESSION.SENIOR }
        const existing = {
          permissions: [{ concessions: [concession], ...createPermission('0001') }]
        }
        const result = await getData(getSampleRequest(existing, {}, { referenceNumber: matchRef }))
        expect(result).toMatchObject({
          permission: expect.objectContaining({
            referenceNumber: matchRef
          }),
          ageConcession: concession,
          ageConcessionText: i18n.age_senior_concession
        })
      })
      it('processes junior concession permissions', async () => {
        const i18n = getMessages()
        const matchRef = '0001'
        const concession = { type: CONCESSION.JUNIOR }
        const existing = {
          permissions: [{ concessions: [concession], ...createPermission('0001') }]
        }
        const result = await getData(getSampleRequest(existing, {}, { referenceNumber: matchRef }))
        expect(result).toMatchObject({
          permission: expect.objectContaining({
            referenceNumber: matchRef
          }),
          ageConcession: concession,
          ageConcessionText: i18n.age_junior_concession
        })
      })
    })
    describe('utility function checks', () => {
      beforeEach(jest.resetAllMocks)
      it('calls licenceTypeDisplay to format the licence type', async () => {
        const existingPermissions = { permissions: [createPermission('0001')] }
        await getData(getSampleRequest(existingPermissions, {}))
        expect(licenceTypeDisplay).toBeCalledTimes(1)
      })

      it('calls licenceTypeDisplay with correct params', async () => {
        const permission = createPermission('0001')
        const request = getSampleRequest({ permissions: [ permission] }, {})
        await getData(request)
        expect(licenceTypeDisplay).toHaveBeenCalledWith( permission, request.i18n.getCatalog() )
      })

      it('calls displayStartTime to format the start time', async () => {
        const test = Symbol('start')
        displayStartTime.mockReturnValueOnce(test)
        const existingPermissions = { permissions: [createPermission('0001')] }
        await getData(getSampleRequest(existingPermissions, {}))
        expect(displayStartTime).toHaveLastReturnedWith(test)
      })

      it('calls displayStartTime with correct params', async () => {
        const test = Symbol('start')
        displayStartTime.mockReturnValueOnce(test)
        const permission = createPermission('0001')
        const request = getSampleRequest({ permissions: [ permission] }, {})
        await getData(request)
        expect(displayStartTime).toHaveBeenCalledWith( request, permission )
      })

      it('calls displayEndTime to format the end time', async () => {
        const test = Symbol('end')
        displayEndTime.mockReturnValueOnce(test)
        const existingPermissions = { permissions: [createPermission('0001')] }
        await getData(getSampleRequest(existingPermissions, {}))
        expect(displayEndTime).toHaveLastReturnedWith(test)
      })

      it('calls displayEndTime with correct params', async () => {
        const test = Symbol('end')
        displayEndTime.mockReturnValueOnce(test)
        const permission = createPermission('0001')
        const request = getSampleRequest({ permissions: [ permission] }, {})
        await getData(request)
        expect(displayEndTime).toHaveBeenCalledWith( request, permission )
      })
    })
  })
})
