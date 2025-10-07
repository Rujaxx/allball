const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const { updateTeamStandings } = require("../../standings/standings-updates");

exports.overrideWinPercentage = async (req, res, next) => {
  try {
    const { eventId, teamId, ...rest } = req.validated;

    const result = await updateTeamStandings(eventId, teamId, rest);

    return sendResponse(res, true, 200, "OK", result);
  } catch (error) {
    next(error);
  }
};
