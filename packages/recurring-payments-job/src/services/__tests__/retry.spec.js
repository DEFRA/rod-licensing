import { retryOnTimeout, isRetryableError, MAX_ATTEMPTS, RETRY_DELAY_MS } from '../retry.js'

describe('retry', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(jest.fn())
    global.setTimeout = jest.fn(cb => cb())
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each([
    ['a node-fetch timeout', { type: 'request-timeout' }, true],
    ['a socket timeout', { code: 'ETIMEDOUT' }, true],
    ['a 500 response', { status: 500 }, true],
    ['a 504 response', { status: 504 }, true],
    ['a 401 response', { status: 401 }, false],
    ['an error with no status', new Error('boom'), false]
  ])('isRetryableError for %s is %p', (_desc, error, expected) => {
    expect(isRetryableError(error)).toBe(expected)
  })

  it('returns the result without retrying when the first attempt succeeds', async () => {
    const operation = jest.fn().mockResolvedValue('result')

    await expect(retryOnTimeout('test', operation)).resolves.toBe('result')
    expect(operation).toHaveBeenCalledTimes(1)
  })

  it('retries after a timeout and returns the result of the successful attempt', async () => {
    const operation = jest.fn().mockRejectedValueOnce({ status: 500 }).mockResolvedValue('result')

    await expect(retryOnTimeout('test', operation)).resolves.toBe('result')
    expect(operation).toHaveBeenCalledTimes(2)
    expect(global.setTimeout).toHaveBeenCalledWith(expect.any(Function), RETRY_DELAY_MS)
  })

  it('does not retry non-retryable errors', async () => {
    const error = { status: 401 }
    const operation = jest.fn().mockRejectedValue(error)

    await expect(retryOnTimeout('test', operation)).rejects.toBe(error)
    expect(operation).toHaveBeenCalledTimes(1)
  })

  it('throws the last error once the maximum attempts are exhausted', async () => {
    const error = { status: 500 }
    const operation = jest.fn().mockRejectedValue(error)

    await expect(retryOnTimeout('test', operation)).rejects.toBe(error)
    expect(operation).toHaveBeenCalledTimes(MAX_ATTEMPTS)
  })
})
