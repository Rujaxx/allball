/* eslint-disable no-console */
/* eslint-disable no-prototype-builtins */
const mongoose = require("mongoose");
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;
const logger = require("../../../app-config/utills/winston.util");
exports.draftModeHelper = async ({
  lastDroppedSlot,
  condition,
  createGameObj,
}) => {
  let checkIfPublished;
  let result;
  try {
    let validateGameId = mongoose.Types.ObjectId.isValid(
      lastDroppedSlot.gameId
    );
    if (validateGameId) {
      condition._id = { $ne: lastDroppedSlot.gameId };
    }

    checkIfPublished = await ScheduleGamesModel.findOne({
      _id: lastDroppedSlot.gameId,
    }).lean();
    if (checkIfPublished) {
      if (
        checkIfPublished.status == "published" &&
        lastDroppedSlot.date // date added to identify difference between tray and Grid drag and drop
      ) {
        console.log(
          "checkIfPublished.status == 'published' && lastDroppedSlot.date"
        );
        await ScheduleGamesModel.findByIdAndUpdate(
          {
            _id: checkIfPublished._id,
          },
          { $set: { isMoved: true } }
        ).lean();
        createGameObj.status = "publishedDraft";
        createGameObj.previousPublishedGameId = checkIfPublished._id;
      } else if (
        checkIfPublished.status == "published" &&
        !lastDroppedSlot.date
      ) {
        console.log(
          "checkIfPublished.status == 'published' && !lastDroppedSlot.date"
        );
        await ScheduleGamesModel.findByIdAndUpdate(
          {
            _id: checkIfPublished._id,
          },
          { $set: { isMoved: true } }
        ).lean();
      } else if (checkIfPublished.status == "publishedDraft") {
        console.log("checkIfPublished.status == 'publishedDraft'");
        let findOneGame = await ScheduleGamesModel.findOne({
          date: new Date(createGameObj.date),
          timeslot: createGameObj.timeslot,
          gameDuration: createGameObj.gameDuration,
          courtid: createGameObj.courtid,
          venueid: createGameObj.venueid,
          eventid: createGameObj.eventid,
          status: "published",
        }).lean();
        if (findOneGame?.status === "published") {
          console.log("findOneGame?.status === 'published'");
          findOneGame = JSON.parse(JSON.stringify(findOneGame));
          createGameObj = JSON.parse(JSON.stringify(createGameObj));
          if (
            findOneGame?._id?.toString() ===
              checkIfPublished?.previousPublishedGameId?.toString() &&
            (findOneGame.teams[0].teamid == createGameObj.teams[0] ||
              findOneGame.teams[0].teamid == createGameObj.teams[0].teamid) &&
            (findOneGame.teams[1].teamid == createGameObj.teams[1] ||
              findOneGame.teams[1].teamid == createGameObj.teams[1].teamid)
          ) {
            console.log(
              "findOneGame?._id?.toString() === checkIfPublished?.previousPublishedGameId?.toString()"
            );
            findOneGame.isMoved = false;
            result = await ScheduleGamesModel.findOneAndUpdate(
              {
                _id: findOneGame?._id,
              },
              {
                $set: {
                  isMoved: false,
                  status: "published",
                  isHomeExhibition: createGameObj?.isHomeExhibition ?? false,
                  isAwayExhibition: createGameObj?.isAwayExhibition ?? false,
                },
              }
            ).lean();
            checkIfPublished = await ScheduleGamesModel.findOneAndUpdate(
              {
                _id: checkIfPublished._id,
              },
              {
                $unset: {
                  previousPublishedGameId: "",
                },
              }
            ).lean();
          } else {
            console.log(
              "findOneGame?._id?.toString() !==  checkIfPublished?.previousPublishedGameId?.toString()"
            );
            createGameObj.status = "publishedDraft";
            createGameObj.previousPublishedGameId =
              checkIfPublished.previousPublishedGameId;
          }
        } else {
          if (lastDroppedSlot.date) {
            createGameObj.status = "publishedDraft";
            createGameObj.previousPublishedGameId =
              checkIfPublished.previousPublishedGameId;
          }
        }
      }
      createGameObj.leftCellHighlighterId =
        checkIfPublished?.leftCellHighlighterId
          ? checkIfPublished?.leftCellHighlighterId
          : null;
      createGameObj.rightCellHighlighterId =
        checkIfPublished?.rightCellHighlighterId
          ? checkIfPublished?.rightCellHighlighterId
          : null;
    }
    return {
      result,
      createGameObj,
      checkIfPublished,
    };
  } catch (error) {
    logger.error("draftModeHelper.draftModeHelper: internal error", {
      error,
    });
    return {
      result,
      createGameObj,
      checkIfPublished,
    };
  }
};

exports.gameWithoutPublishedDraftExists = async (createGameObj) => {
  try {
    let result;
    let searchCondition = {
      date: new Date(createGameObj.date),
      gridTimeSlot: createGameObj.timeslot,
      timeslot: createGameObj.timeslot,
      courtid: createGameObj.courtid,
      venueid: createGameObj.venueid,
      eventid: createGameObj.eventid,
      "teams.0.teamid": createGameObj.teams[0],
      "teams.1.teamid": createGameObj.teams[1],
      status: "published",
      gameDuration: createGameObj.gameDuration,
      isMoved: true,
    };

    let findResult = await ScheduleGamesModel.findOne(searchCondition)
      .select("_id")
      .lean();
    if (findResult) {
      // these is another way to do it to update the isMoved(true) published game (if found) to published isMoved(false);
      let publishedDraftGameExists = await ScheduleGamesModel.findOne({
        previousPublishedGameId: findResult?._id,
      })
        .select("_id")
        .lean();
      if (!publishedDraftGameExists) {
        result = await ScheduleGamesModel.findByIdAndUpdate(findResult._id, {
          $set: {
            isMoved: false,
          },
        }).lean();
      }
    }
    return result;
  } catch (error) {
    logger.error(
      "draftModeHelper.gameWithoutPublishedDraftExists: internal error",
      {
        error,
      }
    );
  }
};

exports.latestEditCheckForPublishedDraft = async (createGameObj) => {
  try {
    let checkMovedGamesExist = await ScheduleGamesModel.find({
      eventid: mongoose.Types.ObjectId(createGameObj.eventid),
      "teams.0.teamid": mongoose.Types.ObjectId(createGameObj.teams[0]),
      "teams.1.teamid": mongoose.Types.ObjectId(createGameObj.teams[1]),
      isMoved: true,
      status: "published",
    })
      .select(
        "_id leftCellHighlighterId rightCellHighlighterId isHomeExhibition isAwayExhibition"
      )
      .lean();
    for (let singleGame of checkMovedGamesExist) {
      let ifPublishedDraftExists = await ScheduleGamesModel.findOne({
        previousPublishedGameId: singleGame._id,
      }).lean();
      if (!ifPublishedDraftExists) {
        createGameObj.previousPublishedGameId = singleGame._id;
        createGameObj.status = "publishedDraft";
        createGameObj.leftCellHighlighterId = singleGame?.leftCellHighlighterId;
        createGameObj.rightCellHighlighterId =
          singleGame?.rightCellHighlighterId;
        createGameObj.isHomeExhibition = singleGame?.isHomeExhibition;
        createGameObj.isAwayExhibition = singleGame?.isAwayExhibition;
        return createGameObj;
      }
    }
    let latestEditCheck = await ScheduleGamesModel.find({
      "latestEdit.eventid": mongoose.Types.ObjectId(createGameObj.eventid),
      "latestEdit.teams.0.teamid": mongoose.Types.ObjectId(
        createGameObj.teams[0]
      ),
      "latestEdit.teams.1.teamid": mongoose.Types.ObjectId(
        createGameObj.teams[1]
      ),
      isMoved: true,
    })
      .select(
        "_id latestEdit leftCellHighlighterId rightCellHighlighterId isHomeExhibition isAwayExhibition"
      )
      .sort("-latestEdit.createdAt")
      .lean();
    for (let singleGame of latestEditCheck) {
      let ifPublishedDraftExists = await ScheduleGamesModel.findOne({
        previousPublishedGameId: singleGame._id,
      })
        .select("_id")
        .lean();
      if (!ifPublishedDraftExists) {
        createGameObj.previousPublishedGameId = singleGame._id;
        createGameObj.status =
          singleGame?.latestEdit?.status ?? "publishedDraft";
        createGameObj.leftCellHighlighterId =
          singleGame?.latestEdit?.leftCellHighlighterId ??
          singleGame?.leftCellHighlighterId;
        createGameObj.rightCellHighlighterId =
          singleGame?.latestEdit?.rightCellHighlighterId ??
          singleGame?.rightCellHighlighterId;
        createGameObj.isHomeExhibition =
          singleGame?.latestEdit?.isHomeExhibition ??
          singleGame?.isHomeExhibition;
        createGameObj.isAwayExhibition =
          singleGame?.latestEdit?.isAwayExhibition ??
          singleGame?.isAwayExhibition;
        break;
      }
    }
    return createGameObj;
  } catch (error) {
    logger.error(
      "draftModeHelper.latestEditCheckForPublishedDraft: internal error",
      {
        error,
      }
    );
    return createGameObj;
  }
};

exports.addToGameHistory = async (result) => {
  try {
    if (mongoose.Types.ObjectId.isValid(result.previousPublishedGameId)) {
      await ScheduleGamesModel.findOneAndUpdate(
        { _id: result.previousPublishedGameId },
        {
          $set: {
            latestEdit: result,
          },
          $push: { gameHistory: result },
        }
      );
    }
    return;
  } catch (error) {
    logger.error("draftModeHelper.addToGameHistory: internal error", {
      error,
    });
    return;
  }
};
