const UserModel = require("../../modules/userAuth/user.model");

module.exports = async (value) => {
  const result = await UserModel.countDocuments({
    phone: value,
    temporary: false,
  });

  return !(result > 0);
};
