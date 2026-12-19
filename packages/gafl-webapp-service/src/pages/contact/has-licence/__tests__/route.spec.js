import { getData } from '../route.js'
import { nextPage } from '../../../../routes/next-page.js'
import pageRoute from '../../../../routes/page-route.js'
import GetDataRedirect from '../../../../handlers/get-data-redirect.js'
import { CONTACT } from '../../../../uri.js'
import * as licenceProcessors from '../../../../processors/licence-type-display.js'
import { CONCESSION, LICENCE_TYPE } from '../../../../processors/mapping-constants.js'

jest.mock('../../../../routes/page-route.js')

const getMessages = () => ({
  interrupt_title: 'interrupt_title',
  interrupt_important: 'interrupt_important',
  interrupt_you_have_1: 'interrupt_you_have_1',
  interrupt_name_has_1: 'interrupt_name_has_1',
  interrupt_name_has_2: 'interrupt_name_has_2',
  interrupt_name_has_3: 'interrupt_name_has_3',
  interrupt_trout_and_coarse_licence: 'interrupt_trout_and_coarse_licence',
  interrupt_salmon_and_sea_trout_licence: 'interrupt_salmon_and_sea_trout_licence',
  interrupt_covered_rods: 'interrupt_covered_rods',
  interrupt_your_current_licence: 'interrupt_your_current_licence',
  interrupt_licence_type: 'interrupt_licence_type',
  interrupt_length: 'interrupt_length',
  interrupt_end: 'interrupt_end',
  interrupt_view_licence_details: 'interrupt_view_licence_details',
  interrupt_could_face_prosecution: 'interrupt_could_face_prosecution',
  interrupt_find_rules: 'interrupt_find_rules',
  interrupt_continue_purchase: 'interrupt_continue_purchase',
  licence_type_12m: 'licence_type_12m',
  licence_type_1d: 'licence_type_1d',
  licence_type_8d: 'licence_type_8d',
  licence_type_radio_salmon: 'licence_type_radio_salmon',
  licence_type_radio_salmon_payment_summary: 'licence_type_radio_salmon_payment_summary',
  licence_type_radio_trout_three_rod: 'licence_type_radio_trout_three_rod',
  licence_type_radio_trout_three_rod_payment_summary: 'licence_type_radio_trout_three_rod_payment_summary',
  licence_type_radio_trout_two_rod: 'licence_type_radio_trout_two_rod',
  licence_type_radio_trout_two_rod_payment_summary: 'licence_type_radio_trout_two_rod_payment_summary'
})

const endDates = aDate => {
  // set an endDate for month when GMT is in effect, not BST
  const endDate = new Date(aDate.getFullYear() + 1, 2, 5)
  const dates = {
    midday: new Date(endDate),
    midnight: new Date(endDate)
  }
  dates.midday.setUTCHours(12, 0, 0, 0)
  dates.midnight.setUTCHours(0, 0, 0, 0)
  return dates
}

const createLicence = ({
  subtype = 'C',
  numberOfRods = '3',
  endDate = new Date(new Date().getFullYear() + 1, 2, 10, 5),
  referenceNumber,
  length = '12M'
} = {}) => {
  const permitBase = {
    '8D': { durationMagnitude: 8, durationDesignator: { description: 'D' } },
    '1D': { durationMagnitude: 1, durationDesignator: { description: 'D' } },
    '12M': { durationMagnitude: 12, durationDesignator: { description: 'M' } },
    fallback: { durationMagnitude: 0, durationDesignator: { description: 'D' } }
  }

  const permit = permitBase?.[length] || permitBase.fallback
  let label
  switch (subtype) {
    case 'C':
      label = LICENCE_TYPE['trout-and-coarse']
      break
    case 'S':
      label = LICENCE_TYPE['salmon-and-sea-trout']
      break
    default:
      label = ''
      break
  }
  return {
    referenceNumber,
    endDate: endDate.toISOString(),
    permit: {
      ...permit,
      permitSubtype: { description: subtype, label },
      numberOfRods
    }
  }
}

const createCurrentPermission = (params = {}) => ({
  isLicenceForYou: false,
  licensee: {
    firstName: 'First',
    lastName: 'Last'
  },
  licenceLength: '12M',
  ...params
})

const getSampleRequest = (existingPermissions = {}, currentPermission = {}) => ({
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
  }
})

describe('The existing licence page', () => {
  describe('default', () => {
    it('should call the pageRoute with has-licence, /buy/has-licence, null, nextPage and getData', async () => {
      expect(pageRoute).toBeCalledWith('has-licence', '/buy/has-licence', null, nextPage, getData)
    })
  })

  describe('getData', () => {
    it.each([
      ['No existing permissions', createCurrentPermission(), []],
      ['licence less than 12 months - 8D licence', createCurrentPermission({ licenceLength: '8D' }), [createLicence()]],
      ['licence less than 12 months - 1D licence', createCurrentPermission({ licenceLength: '1D' }), [createLicence()]]
    ])('redirects to the licence fulfilment page for %s', async (title, currentPermission, permissions) => {
      const existingPermissions = { permissions }
      const getDataRedirectError = new GetDataRedirect(CONTACT.uri)
      const func = getData(getSampleRequest(existingPermissions, currentPermission))
      await expect(func).rejects.toThrow(getDataRedirectError)
    })

    it.each([
      ['senior concession is present', createCurrentPermission({ concessions: [{ type: CONCESSION.SENIOR }] })],
      ['junior concession is present', createCurrentPermission({ concessions: [{ type: CONCESSION.JUNIOR }] })]
    ])('does not redirect to the licence fulfilment page when %s', async (title, currentPermission) => {
      const existingPermissions = { permissions: [createLicence()] }
      const func = getData(getSampleRequest(existingPermissions, currentPermission))
      await expect(func).resolves.toEqual(expect.objectContaining({ rows: expect.any(Array) }))
    })

    it.each([
      [1, 'single permission', [createLicence()]],
      [3, 'multiple permissions', [createLicence(), createLicence(), createLicence()]],
      [1, 'filters licences which are not 12m', [createLicence(), createLicence({ length: '8D' })]]
    ])('returns correct number of permissions (%d): %s', async (expectedCount, title, permissions) => {
      const existingPermissions = { permissions }
      const currentPermission = createCurrentPermission()
      const result = await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(result.rows.length).toEqual(expectedCount)
    })

    it('calls licenceTypeDisplay for each licence', async () => {
      const spy = jest.spyOn(licenceProcessors, 'licenceTypeDisplay')
      const existingPermissions = {
        permissions: [createLicence(), createLicence(), createLicence(), createLicence(), createLicence()]
      }
      const currentPermission = createCurrentPermission()
      await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(spy).toBeCalledTimes(existingPermissions.permissions.length)
    })

    it.each([
      ['does not have link to licence details when isLicenceForYou is false', false, '0001'],
      ['has a link to licence details when isLicenceForYou is true', true, '0001']
    ])('%s', async (title, isLicenceForYou, referenceNumber) => {
      const currentPermission = createCurrentPermission({ isLicenceForYou })
      const existingPermissions = {
        permissions: [createLicence({ referenceNumber })]
      }
      const result = await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(result.rows).toMatchObject([
        [
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: isLicenceForYou ? expect.stringContaining(referenceNumber) : '' })
        ]
      ])
    })

    it('has a link without a reference number if not available', async () => {
      const isLicenceForYou = true
      const currentPermission = createCurrentPermission({ isLicenceForYou })
      const existingPermissions = {
        permissions: [createLicence()]
      }
      const result = await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(result.rows[0][3].html).toMatch('href="/buy/existing-licence-details/"')
    })

    it('correctly orders licences by type (salmon first) and number of rods', async () => {
      const i18n = getMessages()
      const { midnight, midday } = endDates(new Date())
      const existingPermissions = {
        permissions: [
          createLicence({ numberOfRods: '2' }),
          createLicence({ subtype: 'S', endDate: midday }),
          createLicence({ endDate: midnight }),
          createLicence({ subtype: 'S', endDate: midday }),
          createLicence({ endDate: midnight })
        ]
      }
      const currentPermission = createCurrentPermission()

      const result = await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(result.rows).toMatchObject([
        [
          expect.objectContaining({ html: i18n.licence_type_radio_salmon_payment_summary }),
          expect.objectContaining({ html: i18n.licence_type_12m }),
          expect.objectContaining({ html: expect.stringContaining('12:00pm (midday)<br/>5 March') }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: i18n.licence_type_radio_salmon_payment_summary }),
          expect.objectContaining({ html: i18n.licence_type_12m }),
          expect.objectContaining({ html: expect.stringContaining('12:00pm (midday)<br/>5 March') }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: i18n.licence_type_radio_trout_three_rod_payment_summary }),
          expect.objectContaining({ html: i18n.licence_type_12m }),
          expect.objectContaining({ html: expect.stringContaining('11:59pm<br/>4 March') }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: i18n.licence_type_radio_trout_three_rod_payment_summary }),
          expect.objectContaining({ html: i18n.licence_type_12m }),
          expect.objectContaining({ html: expect.stringContaining('11:59pm<br/>4 March') }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: i18n.licence_type_radio_trout_two_rod_payment_summary }),
          expect.objectContaining({ html: i18n.licence_type_12m }),
          // time determined by test run
          expect.objectContaining({ html: expect.stringContaining('5:00am<br/>10 March') }),
          expect.objectContaining({ html: expect.any(String) })
        ]
      ])
    })

    it('returns an empty licence type for licence with an unrecognised permit subtype', async () => {
      const i18n = getMessages()
      const existingPermissions = {
        permissions: [createLicence({ subtype: 'W', numberOfRods: '' })]
      }
      const currentPermission = createCurrentPermission()
      const result = await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(result).toMatchObject({
        rows: expect.objectContaining([
          [
            expect.objectContaining({ html: '' }),
            expect.objectContaining({ html: i18n.licence_type_12m }),
            expect.objectContaining({ html: expect.any(String) }),
            expect.objectContaining({ html: expect.any(String) })
          ]
        ])
      })
    })
  })
})
