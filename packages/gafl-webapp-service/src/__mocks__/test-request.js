/**
 * mockPage - mock the page object in the request
 * @param param0
 * @param param0.payload
 * @param param0.permissions
 * @returns {{get: jest.Mock<{permissions: []}, []>, getCurrentPermission: jest.Mock<{payload: {test: string}}, []>}}
 */
export const mockPage = ({ payload = { test: 'payload' }, permissions = [] }) => ({
  get: jest.fn(() => ({ permissions })),
  getCurrentPermission: jest.fn(() => ({ payload }) )
})

/**
 * mockStatus - mock the status object in the request
 * @param status
 * @returns {{getCurrentPermission: jest.Mock<any, []>, get: jest.Mock<any, any>}}
 */
export const mockStatus = ( status= {}) => ({
  getCurrentPermission: jest.fn(() => (status) ),
  get: jest.fn()
})

/**
 * mockTransaction - mock the transaction object in the request
 * @param transactionPermission
 * @returns {{
 *   get: jest.Mock<any, any>,
 *   getCurrentPermission: jest.Mock<{}, []>,
 *   setCurrentPermission: jest.Mock<any, any>
 *   }}
 */
export const mockTransaction = ( transactionPermission = { licenceLength: '12M', licensee: {} } ) => ({
  get: jest.fn(),
  getCurrentPermission: jest.fn(() => (transactionPermission)),
  setCurrentPermission: jest.fn()
})

/**
 * mockExistingPermissions - mock the existingPermissions object in the request
 * @param permissions
 * @returns {{set: jest.Mock<any, any>, get: jest.Mock<{permissions: {}}, []>}}
 */

export const mockExistingPermissions = ( permissions = {}) => ({
  set: jest.fn(),
  get: jest.fn(() => ({ permissions }) )
})

/**
 * mockRequest - mock the request object
 * @param param0
 * @param param0.page
 * @param param0.status
 * @param param0.transaction
 * @param param0.existingPermissions
 * @returns {{cache: jest.Mock<{helpers: {
 *        page: {get: jest.Mock<{permissions: []}, []>, getCurrentPermission: jest.Mock<{}, []>},
 *        status: {getCurrentPermission: jest.Mock<*, []>, get: jest.Mock<*, *>},
 *        transaction: {get: jest.Mock<*, *>, getCurrentPermission: jest.Mock<{}, []>, setCurrentPermission: jest.Mock<*, *>},
 *        existingPermissions: {set: jest.Mock<*, *>, get: jest.Mock<{permissions: {}}, []>}}}, []
 *      >}}
 */
export const mockRequest = ({
  page = mockPage({}),
  status = mockStatus(),
  transaction = mockTransaction(),
  existingPermissions = mockExistingPermissions()
}) => ({
  cache: jest.fn(() => ({
    helpers: {
      page,
      status,
      transaction,
      existingPermissions
    }
  }))
})
