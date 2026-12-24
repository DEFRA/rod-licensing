import { start, stop, server } from '../../../../__mocks__/test-utils-system.js'
import en from '../../../../locales/en.json'
import cy from '../../../../locales/cy.json'

const renderFallbackLicence = (overrides = {}, messages = en) =>
  server.render('fallback-licence', {
    mssgs: messages,
    data: {
      paymentAmount: '£25',
      customerName: 'Happy Angler',
      licenceStartDate: '9:00am on 17 December 2026',
      licenceExpiryDate: '11:59pm on 16 December 2027',
      postalLicence: false,
      recurringPayment: false,
      uri: {
        new: '/buy/new',
        feedback: 'http://give-us-a-stinker/feedback'
      },
      ...overrides
    }
  })

beforeAll(() => new Promise(resolve => start(resolve)))
afterAll(done => stop(done))

describe('The fallback licence confirmation template', () => {
  it('renders the GOV.UK payment confirmation panel', async () => {
    const html = await renderFallbackLicence()

    expect(html).toContain('govuk-panel--confirmation')
  })

  it('escapes HTML characters in the customer name', async () => {
    const html = await renderFallbackLicence({
      customerName: '<script>alert(1)</script>'
    })

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('renders the licence start date in the confirmation panel', async () => {
    const html = await renderFallbackLicence()

    expect(html).toContain(`${en.fallback_page_licence_valid_from_1}<br /><strong>9:00am on 17 December 2026</strong>`)
  })

  it('renders the licence expiry date in the confirmation panel', async () => {
    const html = await renderFallbackLicence()

    expect(html).toContain(`${en.fallback_page_licence_valid_until_1}<br /><strong>11:59pm on 16 December 2027</strong>`)
  })

  it('renders the Welsh licence start date in the confirmation panel', async () => {
    const html = await renderFallbackLicence({}, cy)

    expect(html).toContain(`${cy.fallback_page_licence_valid_from_1}<br /><strong>9:00am on 17 December 2026</strong>`)
  })

  it('renders the Welsh licence expiry date in the confirmation panel', async () => {
    const html = await renderFallbackLicence({}, cy)

    expect(html).toContain(`${cy.fallback_page_licence_valid_until_1}<br /><strong>11:59pm on 16 December 2027</strong>`)
  })

  it.each([
    {
      description: 'digital licence',
      postalLicence: false,
      expectedText: en.fallback_page_payment_complete_digital_paragraph
    },
    {
      description: 'postal licence',
      postalLicence: true,
      expectedText: en.fallback_page_payment_complete_postal_paragraph
    }
  ])('renders the correct delivery guidance for a $description', async ({ postalLicence, expectedText }) => {
    const html = await renderFallbackLicence({ postalLicence })

    expect(html).toContain(expectedText.replace(/'/g, '&#39;'))
  })

  it('displays future payment information for recurring payments', async () => {
    const html = await renderFallbackLicence({ recurringPayment: true })

    expect(html).toContain(en.fallback_page_rcp_only_body_1)
  })

  it('does not display future payment information for non-recurring payments', async () => {
    const html = await renderFallbackLicence({ recurringPayment: false })

    expect(html).not.toContain(en.fallback_page_rcp_only_body_1)
  })

  it('renders the Welsh payment confirmation heading', async () => {
    const html = await renderFallbackLicence({}, cy)

    expect(html).toContain(cy.fallback_page_payment_complete)
  })
})
