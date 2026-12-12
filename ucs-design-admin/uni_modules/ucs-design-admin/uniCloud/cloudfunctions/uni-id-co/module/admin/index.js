module.exports = {
  ...require('./personal-methods'),
  ...require('./asset-methods'),
  ...require('./dictionary-methods'),
  ...require('./department-methods'),
  ...require('./customer-methods'),
  setUserStatus: require('./set-user-status'),
  deleteUser: require('./delete-user'),
  resetUserPassword: require('./update-user'),
  ...require('./app-methods'),
  ...require('./version-methods'),
  ...require('./access-methods'),
  ...require('./menu-methods'),
  getUserDetail: require('./get-user-detail'),
  listUsers: require('./list-users'),
  getUserOptions: require('./get-user-options'),
  addUser: require('./add-user'),
  updateUser: require('./update-user')
}
