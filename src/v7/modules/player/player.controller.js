const UserModel = require("../userAuth/user.model");
// const PlayerStatsModel = require("../player/playerStats.model");
const { sendResponse } = require("../../helpers/requestHandler.helper");
const logger = require("../../../../app-config/utills/winston.util");

/**
 * @method getAllPlayers
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @param {string} email    Email
 * @param {string} name     Name
 * @description             Get Players from application
 * @returns {Object}
 */
exports.getAllPlayers = async (req, res) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 500;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let seachPlayer = req.query.seachPlayer;
    let skipData = limit * (page - 1);

    let playersFilter = {
      isDelete: false,
      role: "player",
    };

    if (seachPlayer) playersFilter = await searchPlayerFilter(seachPlayer);

    const getPlayers = await UserModel.find(playersFilter)
      .lean()
      .limit(limit)
      .skip(skipData)
      .select([
        "firstName",
        "lastName",
        "profileImage",
        "email",
        "role",
        "phone",
        "gender",
        "birthdate",
        "name",
        "createdAt",
      ])
      .sort({ createdAt: -1 });
    let totalRecords = await UserModel.countDocuments(playersFilter);
    if (getPlayers.length > 0) {
      return sendResponse(
        res,
        true,
        200,
        "Players fetch successfully.",
        getPlayers,
        totalRecords
      );
    } else return sendResponse(res, false, 404, "Players not found.");
  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Something went wrong.", error);
  }
};

// search player by email or name
async function searchPlayerFilter(seachPlayer) {
  try {
    return {
      isDelete: false,
      role: "player",
      $or: [
        { email: { $regex: seachPlayer, $options: "si" } },
        { name: { $regex: seachPlayer, $options: "si" } },
        { firstName: { $regex: seachPlayer, $options: "si" } },
        { lastName: { $regex: seachPlayer, $options: "si" } },
        { phone: { $regex: seachPlayer, $options: "si" } },
      ],
    };
  } catch (error) {
    logger.error(error);
    console.error({ error });
  }
}
