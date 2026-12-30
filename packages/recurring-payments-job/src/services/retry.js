export const MAX_ATTEMPTS = 3
export const RETRY_DELAY_MS = 5000

const TIMEOUT_ERROR_CODES = ['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ECONNRESET']
const MIN_SERVER_ERROR = 500

/**
 * A CRM timeout surfaces in the job as a 5xx response from the Sales API. A timeout
 * calling the Sales API itself surfaces as a node-fetch timeout error.
 */
export const isRetryableError = error =>
  error?.type === 'request-timeout' || TIMEOUT_ERROR_CODES.includes(error?.code) || error?.status >= MIN_SERVER_ERROR

/**
 * Run an idempotent (read-only) operation, retrying if it fails with a timeout or server error
 *
 * @param {string} description what is being attempted, used for logging
 * @param {function(): Promise<any>} operation
 * @returns {Promise<any>}
 */
export const retryOnTimeout = async (description, operation) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation()
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !isRetryableError(error)) {
        throw error
      }
      console.warn(`${description} failed (attempt ${attempt} of ${MAX_ATTEMPTS}), retrying in ${RETRY_DELAY_MS}ms:`, error.message)
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS))
    }
  }
}
