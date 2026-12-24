jest.mock('../services/storm/storm-padlock-cache.js', () => {
  return {
    StormPadlockCache: jest.fn().mockImplementation(() => {
      return {
        getCachedToken: jest.fn(async () => {}),
        setCachedToken: jest.fn(async () => {}),
        disconnect: jest.fn(async () => {})
      }
    })
  }
})
