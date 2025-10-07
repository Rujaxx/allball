const { sendResponse } = require("../../../v7/helpers/requestHandler.helper");
const ScheduleGamesModel =
  require("../../../v7/modules/schedulegames/schedulegames.model").default;
const EventModel = require("../../../v7/modules/event/event.model").default;
const {
  validateConfictingTimings,
} = require("../../../v7/helpers/scheduleMatch.helper");
const { incrementTimeSane } = require("../../../v7/helpers/incrementTime");

exports.patchScheduleGame = async (req, res, next) => {
  const id = req.params.id;
  const patch = req.validated;
  try {
    if (Object.keys(patch).length === 0) {
      return sendResponse(res, true, 422, "No fields to patch");
    }
    const getGame = await ScheduleGamesModel.findById(id);
    if (req.validated.gameDuration) {
      getGame.endTime = incrementTimeSane(
        getGame.timeslot,
        req.validated.gameDuration
      );
    }
    for (let key of Object.keys(req.validated)) {
      getGame[key] = req.validated[key];
    }
    const event = await EventModel.findById(getGame.eventid).lean();
    if (!event) {
      return sendResponse(res, false, 404, "Event not found.");
    }
    const findAllGamesOnDay = await ScheduleGamesModel.find({
      organizationid: event.organizationid,
      date: getGame.date,
      courtid: getGame.courtid,
      isPracticeGame: false,
      _id: { $ne: getGame._id },
    }).lean();

    const checkAgain = validateConfictingTimings(
      findAllGamesOnDay,
      getGame.timeslot,
      getGame.gameDuration,
      event._id
    );
    if (checkAgain) {
      const getEventName = await EventModel.findOne({
        _id: checkAgain.eventid,
      }).lean();
      const eventString = getEventName?.name ? ` for ${getEventName.name}` : ``;
      return sendResponse(
        res,
        false,
        400,
        `This court is already booked between ${checkAgain.startTime} and ${checkAgain.endTime}${eventString}.`
      );
    }
    await getGame.save();
    return sendResponse(res, true, 200, "OK", getGame);
  } catch (error) {
    next(error);
  }
};
