import { useStormPadlock } from '../storm-padlock-helper.js'

describe('useStormPadlock', () => {
  describe.each(['not-set', 'string-other-than-telesales', undefined, 'false'])('when process.env.CHANNEL is %s', channel => {
    beforeEach(() => {
      if (channel === 'not-set') {
        delete process.env.CHANNEL
      } else {
        process.env.channel = channel
      }
    })

    it('returns false even when process.env.USE_STORM_PADLOCK is true', async () => {
      process.env.USE_STORM_PADLOCK = 'true'

      expect(useStormPadlock()).toBeFalsy()
    })
  })

  describe.each(['not-set', 'string-other-than-true', undefined, 'false'])('when process.env.USE_STORM_PADLOCK is %s', toggle => {
    beforeEach(() => {
      if (toggle === 'not-set') {
        delete process.env.USE_STORM_PADLOCK
      } else {
        process.env.USE_STORM_PADLOCK = toggle
      }
    })

    it('returns false even when process.env.CHANNEL is telesales', async () => {
      process.env.CHANNEL = 'telesales'

      expect(useStormPadlock()).toBeFalsy()
    })
  })

  it('returns true when process.env.CHANNEL is telesales and process.env.USE_STORM_PADLOCK is true', async () => {
    process.env.USE_STORM_PADLOCK = 'true'
    process.env.CHANNEL = 'telesales'

    expect(useStormPadlock()).toBeTruthy()
  })
})
