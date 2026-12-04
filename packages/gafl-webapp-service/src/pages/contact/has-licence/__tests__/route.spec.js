import { getData } from '../route.js'
import { nextPage } from '../../../../routes/next-page.js'
import pageRoute from '../../../../routes/page-route.js'
import GetDataRedirect from '../../../../handlers/get-data-redirect.js'
import { CONTACT } from '../../../../uri.js'
import * as licenceProcessors from '../../../../processors/licence-type-display.js'
import { CONCESSION } from '../../../../processors/mapping-constants.js'

jest.mock('../../../../routes/page-route.js')

const getMessages = () => ({
  interrupt_title: 'Your current licence',
  interrupt_important: 'Important',
  interrupt_you_have_1: 'You already have a ',
  interrupt_name_has_1: 'name has 1',
  interrupt_name_has_2: 'name has 2',
  interrupt_name_has_3: 'name has 3',
  interrupt_trout_and_coarse_licence: 'trout and coarse licence',
  interrupt_salmon_and_sea_trout_licence: 'salmon and sea trout licence',
  interrupt_covered_rods: 'This licence also covers you for trout and coarse (up to 3 rods)',
  interrupt_your_current_licence: 'Your current licence',
  interrupt_licence_type: 'Licence type',
  interrupt_length: 'Length',
  interrupt_end: 'Ends',
  interrupt_view_licence_details: 'View licence details',
  interrupt_could_face_prosecution: 'You could face prosecution and a fine if you fish with more than 4 rods and lines',
  interrupt_find_rules: 'Find out which rod fishing rules apply in your area (opens in new tab)',
  interrupt_continue_purchase: 'Continue with purchase',
  licence_type_12m: '12 months',
  licence_type_1d: '1 day',
  licence_type_8d: '8 days',
  licence_type_radio_salmon: 'Salmon and sea trout',
  licence_type_radio_salmon_payment_summary: 'Salmon and sea trout',
  licence_type_radio_trout_three_rod: 'Trout and coarse (up to 3 rods)',
  licence_type_radio_trout_three_rod_payment_summary: 'Trout and coarse (up to 3 rods)',
  licence_type_radio_trout_two_rod: 'Trout and coarse (up to 2 rods)',
  licence_type_radio_trout_two_rod_payment_summary: 'Trout and coarse (up to 2 rods)'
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

const createLicence = ({ subtype = 'C', numberOfRods = '3', endDate = new Date(), referenceNumber } = {}) => {
  let label
  const mssgs = getMessages()
  switch (subtype) {
    case 'C':
      label = 'Trout and coarse'
      break
    case 'S':
      label = mssgs.licence_type_radio_salmon
      break
    default:
      label = ''
      break
  }
  return {
    referenceNumber,
    endDate: endDate.toISOString(),
    permit: {
      permitSubtype: { description: subtype, label },
      durationMagnitude: 12,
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
      ['senior concession is present', createCurrentPermission({ concessions: [{ type: CONCESSION.SENIOR }] })],
      ['junior concession is present', createCurrentPermission({ concessions: [{ type: CONCESSION.JUNIOR }] })],
      ['licence applied for is not 12M', createCurrentPermission({ licenceLength: '8D' })]
    ])('redirects to the licence fulfilment page when %s', async (title, currentPermission) => {
      const existingPermissions = { permissions: [] }
      const getDataRedirectError = new GetDataRedirect(CONTACT.uri)
      const func = async () => await getData(getSampleRequest(existingPermissions, currentPermission))
      await expect(func).rejects.toThrow(getDataRedirectError)
    })

    it.each([
      [1, [createLicence()], 1],
      [3, [createLicence(), createLicence(), createLicence()]]
    ])('returns an array of licences of length %d', async (expectedCount, permissions) => {
      const existingPermissions = { permissions }
      const currentPermission = createCurrentPermission()
      const result = await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(result.rows.length).toEqual(expectedCount)
    })

    it('calls licenceTypeDisplay for each licence', async () => {
      const spy = jest.spyOn(licenceProcessors, 'licenceTypeDisplay')
      const existingPermissions = {
        permissions: [
          createLicence(), createLicence(), createLicence(), createLicence(), createLicence()
        ]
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
        permissions: [createLicence({ referenceNumber })
        ]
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
      expect(result.licences[0].uri.licenceDetails).toBe('/buy/existing-licence-details/')
    })
    it('places a salmon and trout licence first if present', async () => {
      const mssgs = getMessages()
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
          expect.objectContaining({ html: mssgs.licence_type_radio_salmon }),
          expect.objectContaining({ html: mssgs.licence_type_12m }),
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: mssgs.licence_type_radio_salmon }),
          expect.objectContaining({ html: mssgs.licence_type_12m }),
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: mssgs.licence_type_radio_trout_three_rod }),
          expect.objectContaining({ html: mssgs.licence_type_12m }),
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: mssgs.licence_type_radio_trout_three_rod }),
          expect.objectContaining({ html: mssgs.licence_type_12m }),
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: expect.any(String) })
        ],
        [
          expect.objectContaining({ html: mssgs.licence_type_radio_trout_two_rod }),
          expect.objectContaining({ html: mssgs.licence_type_12m }),
          expect.objectContaining({ html: expect.any(String) }),
          expect.objectContaining({ html: expect.any(String) })
        ]
      ])
    })
    it('returns an empty licence type for licence with an unrecognised permit subtype', async () => {
      const mssgs = getMessages()
      const existingPermissions = {
        permissions: [
          createLicence({ subtype: 'W', numberOfRods: '' })
        ]
      }
      const currentPermission = createCurrentPermission()
      const result = await getData(getSampleRequest(existingPermissions, currentPermission))
      expect(result).toMatchObject({
        licences: [
          expect.objectContaining({
            licenceType: '',
            numberOfRods: 0
          })
        ],
        rows: expect.objectContaining([
          [
            expect.objectContaining({ html: '' }),
            expect.objectContaining({ html: mssgs.licence_type_12m }),
            expect.objectContaining({ html: expect.any(String) }),
            expect.objectContaining({ html: expect.any(String) })
          ]
        ])
      })
    })
  })
})
