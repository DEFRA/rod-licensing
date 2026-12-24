import { calculateFallbackEndDate } from '../fallback-licence-dates.js'

const getSamplePermission = (durationMagnitude, durationDesignator) => ({
  permit: {
    durationMagnitude,
    durationDesignator: {
      description: durationDesignator
    }
  }
})

describe('calculateFallbackEndDate', () => {
  it('calculates the correct expiry date for a 12-month licence starting in December', () => {
    const permission = getSamplePermission(12, 'M')
    const startDate = '2026-12-24T16:07:00.000Z'

    const endDate = calculateFallbackEndDate(permission, startDate)

    expect(endDate).toBe('2027-12-23T23:59:59.999Z')
  })

  it.each([
    {
      description: '1-day licence',
      durationMagnitude: 1,
      expectedEndDate: '2026-12-25T16:07:00.000Z'
    },
    {
      description: '8-day licence',
      durationMagnitude: 8,
      expectedEndDate: '2027-01-01T16:07:00.000Z'
    }
  ])('calculates the correct expiry date for a $description', ({ durationMagnitude, expectedEndDate }) => {
    const permission = getSamplePermission(durationMagnitude, 'D')
    const startDate = '2026-12-24T16:07:00.000Z'

    const endDate = calculateFallbackEndDate(permission, startDate)

    expect(endDate).toBe(expectedEndDate)
  })

  it.each([
    ['2027-03-01T00:00:00.000Z', '2028-02-29T23:59:59.999Z'],
    ['2028-03-01T00:00:00.000Z', '2029-02-28T23:59:59.999Z'],
    ['2031-03-01T00:00:00.000Z', '2032-02-29T23:59:59.999Z'],
    ['2032-03-01T00:00:00.000Z', '2033-02-28T23:59:59.999Z'],
    ['2027-03-02T00:00:00.000Z', '2028-03-01T23:59:59.999Z'],
    ['2024-02-29T00:00:00.000Z', '2025-02-28T23:59:59.999Z']
  ])('calculates the correct 12-month expiry for a licence starting %s', (startDate, expectedEndDate) => {
    const permission = getSamplePermission(12, 'M')

    const endDate = calculateFallbackEndDate(permission, startDate)

    expect(endDate).toBe(expectedEndDate)
  })

  it.each([
    {
      description: 'starts and finishes during BST',
      startDate: '2020-06-01T00:00:00.000Z',
      expectedEndDate: '2021-05-31T22:59:59.999Z'
    },
    {
      description: 'starts during BST and finishes during GMT',
      startDate: '2018-03-27T00:00:00.000Z',
      expectedEndDate: '2019-03-26T23:59:59.999Z'
    },
    {
      description: 'starts during GMT and finishes during BST',
      startDate: '2020-10-26T00:00:00.000Z',
      expectedEndDate: '2021-10-25T22:59:59.999Z'
    }
  ])('calculates the correct 12-month expiry when a licence $description', ({ startDate, expectedEndDate }) => {
    const permission = getSamplePermission(12, 'M')

    const endDate = calculateFallbackEndDate(permission, startDate)

    expect(endDate).toBe(expectedEndDate)
  })
})
