const mongoose = require("mongoose");
const LibraryModel = require("./library.model");
const VideoModel = require("../scoreboard/video.model");
const TeamLibraryModel = require("./teamLibrary.model");
const ProfileModel = require("../profile/profile.modal");
const TeamRoleModel = require("../teams/teamRole.model").default;
const { sendResponse } = require("../../helpers/requestHandler.helper");
const logger = require("../../../../app-config/utills/winston.util");
const { makeLookupUnwind } = require("../../../common/helpers/mongo-utils");
const { getSportCategoryLibrary, getPrivateSportCategoryLibrary, getPublicSportCategoryLibrary,
  getSportCategoryCatalogBySport, getSportData
} = require("../sport/services");
const {
  getFolderById,
  getFileById,
  getFileWithLibraryInfo,
  updateFile,
  createFile, getFoldersCatalogBySportCategory, createPersonalEmptyFolder,
  getFoldersBySportCategoryLibrary,
} = require("./services");
const { getUserProfileIds, getPlainUser } = require("../userAuth/services/user.service");
const { getUserTeamRole } = require("../teams/services/team.service");
const { roles } = require("../../config/constants");
const { CDN } = require("../../config/constants");

/**
 * @method addContentToLibrary
 * @description Add content to the library
 * @param {string} type - Type of the content
 * @param {string} name - Name of the content
 * @param {string} libraryType - libraryType of the content
 * @param {string} libraryCategory - libraryCategory of the content
 * @param {string} coachNotes - coachNotes
 * @param {string} publicDescription - publicDescription
 * @param {string} link - youTube link
 * @param {string} file - video
 * @returns {Object}
 */
exports.addContentToLibrary = async (req, res, next) => {
  try {
    const {
      type,
      link,
      name,
      libraryType,
      libraryCategory,
      coachComments,
      publicDescription,
      complexity,
      destination,
      isPublicLibrary,
      teamId,
    } = req.body;
    const createdBy = req.user.id;
    const teamIds = teamId || [];

    let addVideo = await VideoModel.create({
      type,
      videoUrl: link,
      createdBy,
    });

    // add content to public even if he adds them to My team or My content
    let contentBody = {
      type,
      name,
      libraryType,
      libraryCategory,
      videoId: addVideo._id,
      coachComments,
      publicDescription,
      createdBy,
      complexity,
      destination,
      isPublicLibrary: false,
    };

    let newContent;

    if (isPublicLibrary) {
      contentBody.isPublicLibrary = true;
      contentBody.destination = "public library";
      await LibraryModel.create(contentBody);
    }

    if (req.body.destination != "public library" || !req.body.isPublicLibrary) {
      if (
        (teamIds.length > 0 && req.body.destination == "my team") ||
        req.user.role == "coach"
      ) {
        contentBody.destination = "my team";
        newContent = await LibraryModel.create(contentBody);
        await TeamLibraryModel.create({
          teamIds: teamIds,
          name,
          libraryId: newContent._id,
        });
        contentBody.destination = "my library";
        newContent = await LibraryModel.create(contentBody);
        await TeamLibraryModel.create({
          name,
          createdBy,
          libraryId: newContent._id,
        });
      } else {
        contentBody.destination = "my library";
        newContent = await LibraryModel.create(contentBody);
        await TeamLibraryModel.create({
          name,
          createdBy,
          libraryId: newContent._id,
        });
      }
    } else {
      contentBody.destination = "my library";
      newContent = await LibraryModel.create(contentBody);
      await TeamLibraryModel.create({
        name,
        createdBy,
        libraryId: newContent._id,
      });
    }

    return sendResponse(
      res,
      true,
      200,
      "Content added to the library successfully.",
      newContent
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getPublicContentByType
 * @description            get public content by type
 * @param {number} type    Type of the content
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @returns {Object}
 */
exports.getPublicContentByType = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    if (!req.query.type) {
      return sendResponse(res, false, 422, "type is required");
    }
    const pipeline = [
      {
        $match: {
          type: req.query.type,
          destination: "public library",
        },
      },
      ...videoLookupStage,
      {
        $group: {
          _id: "$libraryCategory",
          type: {
            $first: "$type",
          },
          videos: {
            $push: {
              _id: "$videoData._id",
              videoUrl: replaceBallerapp("$videoData.videoUrl"),
              libraryId: "$_id",
              name: "$name",
              thumbnailURL: { $ifNull: ["$videoData.thumbnailURL", ""] },
              complexity: "$complexity",
            },
          },
          totalCount: { $sum: 1 },
        },
      },
      libraryProjectStage,
      sortStage,
      { $skip: skipData },
      { $limit: limit },
    ];
    const getVideosData = await LibraryModel.aggregate(pipeline);

    return sendResponse(
      res,
      true,
      200,
      "videos fetched successfully.",
      getVideosData
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method addLibraryContentToTeams
 * @description             Update the TeamId for the content
 * @returns {Object}
 */
exports.addLibraryContentToTeams = async (req, res, next) => {
  try {
    const { libraryId, teamId, name } = req.body;
    if (!libraryId) {
      return sendResponse(res, false, 422, "libraryId is required.");
    }
    if (!teamId) {
      return sendResponse(res, false, 422, "teamId is required.");
    }

    let updateLibraryData;
    let libraryData = await LibraryModel.findById({ _id: libraryId });
    if (!libraryData)
      return sendResponse(res, true, 200, "library content not found.");

    let contentBody = {
      type: libraryData.type,
      name: name ? name : libraryData.name,
      libraryType: libraryData.libraryType,
      libraryCategory: libraryData.libraryCategory,
      videoId: libraryData.videoId,
      coachComments: libraryData.coachComments,
      publicDescription: libraryData.publicDescription,
      createdBy: libraryData.createdBy,
      complexity: libraryData.complexity,
      destination: libraryData.destination,
      isPublicLibrary: false,
    };

    let newContent;
    if (teamId.length > 0 || req.user.role == "coach") {
      contentBody.destination = "my team";
      newContent = await LibraryModel.create(contentBody);
      updateLibraryData = await TeamLibraryModel.create({
        teamIds: teamId,
        name: name ? name : newContent.name,
        libraryId: newContent._id,
        updatedAt: Date.now(),
      });
      contentBody.destination = "my library";
      newContent = await LibraryModel.create(contentBody);
      updateLibraryData = await TeamLibraryModel.create({
        name: name ? name : newContent.name,
        createdBy: req.user.id,
        libraryId: newContent._id,
      });
    } else {
      contentBody.destination = "my library";
      newContent = await LibraryModel.create(contentBody);
      updateLibraryData = await TeamLibraryModel.create({
        name: name ? name : newContent.name,
        createdBy: req.user.id,
        libraryId: newContent._id,
      });
    }

    if (updateLibraryData) {
      return sendResponse(
        res,
        true,
        200,
        "content added successfully.",
        updateLibraryData
      );
    } else {
      return sendResponse(res, false, 404, "Content not added.");
    }
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getContentById
 * @description            get my team content by type
 * @param {number} id       content id
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @returns {Object}
 */
exports.getContentById = async (req, res, next) => {
  try {
    if (!req.query.id) {
      return sendResponse(res, false, 422, "Id is required");
    }
    const contentData = await LibraryModel.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(req.query.id),
        },
      },
      ...videoLookupStage,
      {
        $addFields: {
          "videoData.videoUrl": replaceBallerapp("$videoData.videoUrl"),
        },
      },
      {
        $lookup: {
          from: "teamlibraries",
          localField: "_id",
          foreignField: "libraryId",
          as: "result",
        },
      },
      {
        $unwind: {
          path: "$result",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          "videoData.teamIds": "$result.teamIds",
        },
      },
      {
        $project: {
          name: 1,
          type: 1,
          libraryCategory: 1,
          libraryType: 1,
          videoId: 1,
          coachComments: 1,
          createdBy: 1,
          publicDescription: 1,
          complexity: 1,
          destination: 1,
          isPublicLibrary: 1,
          createdAt: 1,
          videoData: 1,
        },
      },
    ]);
    return sendResponse(
      res,
      true,
      200,
      "content fetched successfully.",
      contentData
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getMyteamsContentByType
 * @description            get my team content by type
 * @param {number} type    Type of the content
 * @param {number} teamId  Team id
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @returns {Object}
 */
exports.getMyteamsContentByType = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    if (!req.query.type) {
      return sendResponse(res, false, 422, "type is required");
    }
    if (!req.query.teamId) {
      return sendResponse(res, false, 422, "teamId is required");
    }
    let pipeline = [
      {
        $match: {
          teamIds: {
            $in: [mongoose.Types.ObjectId(req.query.teamId)],
          },
        },
      },
      ...librariesLookupStage,
      ...makeGroupBylibrary,
      {
        $match: {
          "libraryData.type": req.query.type,
        },
      },
      generateGroupStage("videos"),
      libraryProjectStage,
      sortStage,
      { $skip: skipData },
      { $limit: limit },
    ];
    const getVideosData = await TeamLibraryModel.aggregate(pipeline);

    return sendResponse(
      res,
      true,
      200,
      "teams data fetched successfully.",
      getVideosData
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method getMyContent
 * @description            get my content by type
 * @param {number} type    Type of the content
 * @param {number} limit    Number of records per page
 * @param {number} page     Page number
 * @returns {Object}
 */

exports.getMyContent = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    let pipeline = [
      {
        $match: {
          createdBy: mongoose.Types.ObjectId(req.user.id),
        },
      },
      ...librariesLookupStage,
      ...makeGroupBylibrary,
      {
        $match: {
          "libraryData.type": req.query.type,
        },
      },
      generateGroupStage("videosData"),
      libraryProjectStage,
      sortStage,
      { $skip: skipData },
      { $limit: limit },
    ];
    const myContentData = await TeamLibraryModel.aggregate(pipeline);

    if (myContentData) {
      return sendResponse(
        res,
        true,
        200,
        "content fetched successfully.",
        myContentData
      );
    } else {
      return sendResponse(res, true, 200, "no content found.");
    }
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method editContent
 * @description                 edit my content by type
 * @param {number} libraryId    Id of the content
 * @returns {Object}
 */

exports.editContent = async (req, res, next) => {
  try {
    if (!req.query.libraryId) {
      return sendResponse(res, false, 422, "Id is required.");
    }

    let updateLibraryData;
    let teamIds = req.body?.teamId ? req.body.teamId : [];
    const libraryData = await LibraryModel.findById(req.query.libraryId);

    if (!libraryData) {
      return sendResponse(res, false, 404, "Library content not found.");
    }
    let contentExists = await TeamLibraryModel.exists({
      libraryId: mongoose.Types.ObjectId(req.query.libraryId),
      teamIds: { $in: teamIds.map((id) => mongoose.Types.ObjectId(id)) },
    });

    let myContentExists = await TeamLibraryModel.exists({
      libraryId: mongoose.Types.ObjectId(req.query.libraryId),
      createdBy: mongoose.Types.ObjectId(req.user.id),
    });
    let updateData = {
      publicDescription: req.body.publicDescription,
      coachComments: req.body.coachComments,
      name: req.body.name,
      destination: req.body.destination,
      complexity: req.body.complexity,
      type: req.body.type,
      updatedAt: Date.now(),
      libraryCategory: req.body.libraryCategory,
      libraryType: req.body.libraryType,
      isPublicLibrary: req.body.isPublicLibrary,
      videoId: req.body.videoId ? req.body.videoId : libraryData.videoId,
      createdBy: req.user.id,
    };

    let videoData = await VideoModel.findById(libraryData.videoId);
    let addVideo = await VideoModel.create({
      type: req.body.type,
      videoUrl: req.body.link,
      userId: req.user.id,
      thumbnailURL: req.body.thumbnailURL
        ? req.body.thumbnailURL
        : videoData.thumbnailURL,
    });
    let publicData = await LibraryModel.findOne({
      _id: req.query.libraryId,
      isPublicLibrary: false,
      destination: "public library",
    });

    if (req.body.isPublicLibrary && !libraryData.isPublicLibrary) {
      if (publicData) {
        updateLibraryData = await LibraryModel.findByIdAndUpdate(
          req.query.libraryId,
          { $set: updateData },
          { upsert: true, new: true }
        );
      } else {
        updateData.destination = "public library";
        updateData.isPublicLibrary = true;
        let videoData = await VideoModel.create(addVideo);
        updateData.videoId = videoData._id;
        await LibraryModel.create(updateData);
      }
    }

    updateData.destination = req.body.destination;
    updateData.isPublicLibrary = req.body.isPublicLibrary;

    if (req.user.id == libraryData.createdBy) {
      if (req.body.link || req.body.type) {
        updateLibraryData = await VideoModel.findByIdAndUpdate(
          libraryData.videoId,
          {
            $set: {
              videoUrl: req.body.link,
              type: req.body.type,
              updatedAt: Date.now(),
            },
          },
          { upsert: true, new: true }
        );
        updateLibraryData = await LibraryModel.findByIdAndUpdate(
          req.query.libraryId,
          { $set: updateData },
          { upsert: true, new: true }
        );
      }
      if (teamIds.length > 0 && req.body.destination === "my team") {
        if (!contentExists && !myContentExists) {
          await TeamLibraryModel.create({
            teamIds: req.body.teamId,
            name: req.body.name != null ? req.body.name : libraryData.name,
            libraryId: req.query.libraryId,
          });
        } else {
          if (
            myContentExists &&
            libraryData.destination != req.body.destination &&
            req.body.destination == "my team"
          ) {
            await TeamLibraryModel.findOneAndUpdate(
              { libraryId: req.query.libraryId },
              {
                $set: {
                  name: req.body.name,
                  teamIds: req.body.teamId,
                  updatedAt: Date.now(),
                },
                $unset: {
                  createdBy: 1,
                },
              },
              { upsert: true, new: true }
            );
          } else {
            await TeamLibraryModel.findOneAndUpdate(
              { libraryId: req.query.libraryId },
              {
                $set: {
                  name: req.body.name,
                  teamIds: req.body.teamId,
                  updatedAt: Date.now(),
                },
              },
              { upsert: true, new: true }
            );
          }
        }

        updateLibraryData = await LibraryModel.findByIdAndUpdate(
          req.query.libraryId,
          { $set: updateData },
          { upsert: true, new: true }
        );
      } else if (req.body.destination == "my library") {
        if (!contentExists && !myContentExists) {
          await TeamLibraryModel.create({
            name: req.body.name,
            createdBy: req.user.id,
            libraryId: req.query.libraryId,
          });
        } else {
          if (
            myContentExists &&
            libraryData.destination != req.body.destination &&
            req.body.destination == "my library"
          ) {
            await TeamLibraryModel.findOneAndUpdate(
              { libraryId: req.query.libraryId },
              {
                $set: {
                  name: req.body.name,
                  updatedAt: Date.now(),
                  createdBy: req.user.id,
                },
                $pull: {
                  teamIds: req.body.teamId,
                },
              },
              { upsert: true, new: true }
            );
          } else {
            await TeamLibraryModel.findOneAndUpdate(
              { libraryId: req.query.libraryId },
              {
                $set: {
                  name: req.body.name,
                  createdBy: req.user.id,
                  updatedAt: Date.now(),
                },
              },
              { upsert: true, new: true }
            );
          }
        }

        // if(req.body.isPublicLibrary == updateLibraryData.isPublicLibrary){
        //   updateData.isPublicLibrary = req.body.isPublicLibrary;
        // }
        updateLibraryData = await LibraryModel.findByIdAndUpdate(
          req.query.libraryId,
          { $set: updateData },
          { upsert: true, new: true }
        );
      } else {
        if (libraryData.destination != req.body.destination) {
          await TeamLibraryModel.findOneAndUpdate(
            { libraryId: req.query.libraryId },
            {
              $set: {
                name: req.body.name,
                updatedAt: Date.now(),
                createdBy: req.user.id,
              },
              $pull: {
                teamIds: req.body.teamId,
              },
            },
            { upsert: true, new: true }
          );
        }
        const updateObject = {
          name: req.body.name,
          updatedAt: Date.now(),
        };

        if (req.body.teamId.length > 0) {
          updateObject.teamIds = req.body.teamId;
        } else {
          updateObject.teamIds = [];
        }
        await TeamLibraryModel.findOneAndUpdate(
          { libraryId: req.query.libraryId },
          { $set: updateObject },
          { upsert: true, new: true }
        );
      }
    } else if (
      req.user.id != libraryData.createdBy ||
      req.user.role == "coach"
    ) {
      if (teamIds.length > 0 && req.body.destination === "my team") {
        if (req.body.link || req.body.type) {
          updateLibraryData = await VideoModel.findByIdAndUpdate(
            libraryData.videoId,
            {
              $set: {
                videoUrl: req.body.link,
                type: req.body.type,
                updatedAt: Date.now(),
              },
            },
            { upsert: true, new: true }
          );
          updateLibraryData = await LibraryModel.findByIdAndUpdate(
            req.query.libraryId,
            { $set: updateData },
            { upsert: true, new: true }
          );
        }
        if (!contentExists && !myContentExists) {
          await TeamLibraryModel.create({
            teamIds: req.body.teamId,
            name: req.body.name != null ? req.body.name : libraryData.name,
            libraryId: req.query.libraryId,
          });
        } else {
          if (
            myContentExists &&
            libraryData.destination != req.body.destination &&
            req.body.destination == "my team"
          ) {
            await TeamLibraryModel.findOneAndUpdate(
              { libraryId: req.query.libraryId },
              {
                $set: {
                  name: req.body.name,
                  teamIds: req.body.teamId,
                  updatedAt: Date.now(),
                },
                $unset: {
                  createdBy: 1,
                },
              },
              { upsert: true, new: true }
            );
          } else {
            await TeamLibraryModel.findOneAndUpdate(
              { libraryId: req.query.libraryId },
              {
                $set: {
                  name: req.body.name,
                  teamIds: req.body.teamId,
                  updatedAt: Date.now(),
                },
              },
              { upsert: true, new: true }
            );
          }
        }

        updateLibraryData = await LibraryModel.findByIdAndUpdate(
          req.query.libraryId,
          { $set: updateData },
          { upsert: true, new: true }
        );
      } else {
        updateLibraryData = await VideoModel.findByIdAndUpdate(
          libraryData.videoId,
          {
            $set: {
              videoUrl: req.body.link,
              type: req.body.type,
              updatedAt: Date.now(),
            },
          },
          { upsert: true, new: true }
        );
        updateLibraryData = await LibraryModel.findByIdAndUpdate(
          req.query.libraryId,
          { $set: updateData },
          { upsert: true, new: true }
        );
      }
    } else {
      return sendResponse(res, true, 200, "You cannot edit the content.");
    }

    if (updateLibraryData) {
      return sendResponse(
        res,
        true,
        200,
        "Content updated successfully.",
        updateLibraryData
      );
    } else {
      return sendResponse(res, false, 404, "Content not updated.");
    }
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method removeContent
 * @description                 remove content added to the teams
 * @param {number} libraryId    Id of the content
 * @returns {Object}
 */

exports.removeContent = async (req, res, next) => {
  try {
    const { libraryId, teamId } = req.query;
    let destination = "my library";

    if (!libraryId) {
      return sendResponse(res, false, 400, "Id is required.");
    }
    let dataToBeRemoved;
    let contentExists;
    const libraryData = await LibraryModel.findById(libraryId);

    if (teamId) {
      contentExists = await TeamLibraryModel.findOne({
        $and: [
          { libraryId: mongoose.Types.ObjectId(libraryId) }, // Check for matching _id
          { teamIds: { $in: [teamId] } }, // Check for matching teamId
        ],
      }).lean();
    } else {
      contentExists = await TeamLibraryModel.findOne({
        $and: [
          { libraryId: mongoose.Types.ObjectId(libraryId) }, // Check for matching _id
          { createdBy: mongoose.Types.ObjectId(req.user.id) },
        ],
      }).lean();
    }
    if (!contentExists) {
      return sendResponse(res, false, 404, "Content not found.");
    }

    if (libraryData.createdBy == req.user.id) {
      let contentCoexits = await TeamLibraryModel.findById(contentExists._id);
      if (libraryData.destination === "my library") {
        if (contentCoexits.createdBy && contentCoexits.teamIds.length > 0) {
          dataToBeRemoved = await TeamLibraryModel.findByIdAndUpdate(
            contentExists._id,
            {
              $unset: {
                createdBy: 1,
              },
            },
            { upsert: true, new: true }
          );
        } else {
          dataToBeRemoved = await TeamLibraryModel.findByIdAndDelete(
            contentExists._id
          );
        }
      } else {
        if (
          contentCoexits.teamIds.includes(teamId) &&
          contentCoexits.createdBy
        ) {
          dataToBeRemoved = await TeamLibraryModel.findByIdAndUpdate(
            contentExists._id,
            {
              $pull: {
                teamIds: teamId,
              },
            },
            { upsert: true, new: true }
          );
        } else {
          dataToBeRemoved = await TeamLibraryModel.findByIdAndUpdate(
            contentExists._id,
            {
              $pull: {
                teamIds: teamId,
              },
            },
            { upsert: true, new: true }
          );
        }
      }
      // dataToBeRemoved = await Promise.all([
      //   TeamLibraryModel.findByIdAndDelete(contentExists._id),
      //   TeamLibraryModel.deleteMany({ libraryId: libraryId }),
      //   LibraryModel.findByIdAndDelete(libraryId),
      // ]);
    } else if (
      (teamId && libraryData.createdBy != req.user.id) ||
      req.user.role === "coach"
    ) {
      //to be add if destination is team then remove from that section itself
      // if(destination == "my library") need to add this check and need content ids too for spefeic
      dataToBeRemoved = await TeamLibraryModel.findByIdAndUpdate(
        contentExists._id,
        {
          $pull: {
            teamIds: teamId,
          },
        },
        { upsert: true, new: true }
      );
    } else {
      if (
        destination == "my library" &&
        !teamId &&
        libraryData.createdBy != req.user.id
      ) {
        dataToBeRemoved = await TeamLibraryModel.findByIdAndUpdate(
          contentExists._id,
          {
            $unset: {
              createdBy: 1,
            },
          },
          { upsert: true, new: true }
        );
      } else {
        dataToBeRemoved = await TeamLibraryModel.findByIdAndDelete(
          contentExists._id
        );
      }
    }

    if (!dataToBeRemoved) {
      return sendResponse(res, false, 500, "Failed to remove content.");
    }

    return sendResponse(res, true, 200, "Content removed successfully.");
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

function checkTeam(team) {
  if (team.teamId != null) return team;
}

//get the list of teams of the logged in user
exports.getTeams = async (req, res, next) => {
  try {
    if (!req.user.id) {
      return sendResponse(res, false, 422, "User id required.");
    }
    let check = await ProfileModel.findOne({
      _id: req.user.id,
    }).lean();
    if (!check) {
      return sendResponse(res, false, 404, "User not found.");
    }

    let condition = {
      profileId: req.user.id,
      status: "Accepted",
      isDeleted: false,
      role: { $in: ["coach", "assistantCoach", "programManager"] },
    };

    let result = await TeamRoleModel.find({
      ...condition,
    })
      .populate([
        {
          path: "teamId",
          select: [
            "name",
            "organizationAdded",
            "logo",
            "primaryTeamColor",
            "secondaryTeamColor",
            "tertiaryTeamColor",
            "colorCode",
            "gender",
            "minGrade",
            "maxGrade",
          ],
          skipInvalidIds: true,
        },
      ])
      .select(["_id"])
      .lean()
      .sort({ createdAt: -1 });

    const filterResult = result.filter(checkTeam);
    if (filterResult.length < 1) {
      return sendResponse(res, true, 404, "Teams detail not found.");
    }

    return sendResponse(
      res,
      true,
      200,
      "Teams detail fetched successfully.",
      filterResult
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * @method viewAllForLibrary
 * @description                  view all videos
 * @param {string} libraryType - libraryType of the content
 * @param {string} libraryCategory - libraryCategory of the content
 * @param {string} type - type of video (like play/drill)
 * @param {string} teamId - Need teamId only for team library
 * @returns {Object}
 */
exports.viewAllForLibrary = async (req, res, next) => {
  try {
    let limit = req.query.limit ? parseInt(req.query.limit) : 100;
    let page = req.query.page ? parseInt(req.query.page) : 1;
    let skipData = limit * (page - 1);
    if (!req.query.type) {
      return sendResponse(res, false, 422, "Type is required.");
    }

    if (!req.query.libraryType) {
      return sendResponse(res, false, 422, "Library type is required.");
    }

    if (!req.query.libraryCategory) {
      return sendResponse(res, false, 422, "Library category is required.");
    }

    let pipeline = [];
    let getVideosData;
    let { libraryType, libraryCategory } = req.query;
    if (libraryType == "public library") {
      pipeline = [
        {
          $match: {
            type: req.query.type,
            destination: "public library",
          },
        },
        ...videoLookupStage,
        {
          $group: {
            _id: "$libraryCategory",
            type: {
              $first: "$type",
            },
            videos: {
              $push: {
                _id: "$videoData._id",
                videoUrl: replaceBallerapp("$videoData.videoUrl"),
                libraryId: "$_id",
                name: "$name",
                thumbnailURL: { $ifNull: ["$videoData.thumbnailURL", ""] },
                complexity: "$complexity",
              },
            },
            totalCount: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            libraryCategory: "$_id",
            type: 1,
            videos: "$videos",
            totalCount: 1,
          },
        },
        sortStage,
        {
          $match: {
            libraryCategory: req.query.libraryCategory,
          },
        },
      ];

      getVideosData = await LibraryModel.aggregate(pipeline);

      if (getVideosData.length < 1) {
        return sendResponse(res, true, 200, "No data found!.");
      }

      if (getVideosData[0].videos && getVideosData[0].videos.length < 1) {
        return sendResponse(res, true, 200, "No data found!.");
      }
      let paginatedVideos = getVideosData[0].videos.slice(
        skipData,
        skipData + limit
      );
      getVideosData[0].videos = paginatedVideos;
    } else if (libraryType == "my library") {
      getVideosData = await TeamLibraryModel.aggregate([
        {
          $match: {
            createdBy: mongoose.Types.ObjectId(req.user.id),
          },
        },
        ...librariesLookupStage,
        ...makeGroupBylibrary,
        {
          $match: {
            "libraryData.type": req.query.type,
          },
        },
        {
          $group: {
            _id: "$libraryData.libraryCategory",
            videosData: {
              $push: {
                _id: "$videoData._id",
                videoUrl: replaceBallerapp("$videoData.videoUrl"),
                libraryId: "$libraryData._id",
                name: { $ifNull: ["$name", "$libraryData.name"] },
                thumbnailURL: { $ifNull: ["$videoData.thumbnailURL", ""] },
                complexity: "$libraryData.complexity",
              },
            },
            totalCount: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            libraryCategory: "$_id",
            videos: "$videosData",
            totalCount: 1,
          },
        },
        sortStage,
        {
          $match: {
            libraryCategory: req.query.libraryCategory,
          },
        },
      ]);

      if (getVideosData.length < 1) {
        return sendResponse(res, true, 200, "No data found!.");
      }

      if (getVideosData[0].videos && getVideosData[0].videos.length < 1) {
        return sendResponse(res, true, 200, "No data found!.");
      }
      let paginatedVideos = getVideosData[0].videos.slice(
        skipData,
        skipData + limit
      );
      getVideosData[0].videos = paginatedVideos;
    } else if (libraryType == "team library") {
      if (!req.query.teamId) {
        return sendResponse(
          res,
          false,
          422,
          "Team Id is required for team library type."
        );
      }
      pipeline = [
        {
          $match: {
            teamIds: {
              $in: [mongoose.Types.ObjectId(req.query.teamId)],
            },
          },
        },
        ...librariesLookupStage,
        ...makeGroupBylibrary,
        {
          $match: {
            "libraryData.type": req.query.type,
          },
        },
        {
          $group: {
            _id: "$libraryData.libraryCategory",
            videos: {
              $push: {
                _id: "$videoData._id",
                videoUrl: replaceBallerapp("$videoData.videoUrl"),
                libraryId: "$libraryData._id",
                name: "$libraryData.name",
                thumbnailURL: { $ifNull: ["$videoData.thumbnailURL", ""] },
                complexity: "$libraryData.complexity",
              },
            },
            totalCount: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            libraryCategory: "$_id",
            name: 1,
            videos: "$videos",
            totalCount: 1,
          },
        },
        sortStage,
        {
          $match: {
            libraryCategory: libraryCategory,
          },
        },
        { $skip: skipData },
        { $limit: limit },
      ];
      getVideosData = await TeamLibraryModel.aggregate(pipeline);

      if (getVideosData.length < 1) {
        return sendResponse(res, true, 200, "No data found!.");
      }

      if (!getVideosData[0].videos && getVideosData[0].videos.length < 1) {
        return sendResponse(res, true, 200, "No data found!.");
      }
      let paginatedVideos = getVideosData[0].videos.slice(
        skipData,
        skipData + limit
      );
      getVideosData[0].videos = paginatedVideos;
    } else {
      return sendResponse(res, false, 400, "Invalid library type.");
    }

    if (getVideosData.length < 1) {
      return sendResponse(res, true, 200, "No data found!.");
    }
    let totalRecords = getVideosData[0].totalCount;
    return sendResponse(
      res,
      true,
      200,
      "Data fetched successfully",
      getVideosData,
      totalRecords
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.addTeamsContent = async (req, res, next) => {
  try {
    const { libraryId, teamId, name } = req.body;
    if (!libraryId) {
      return sendResponse(res, false, 422, "libraryId is required.");
    }

    if (!teamId) {
      return sendResponse(res, false, 422, "teamId is required.");
    }

    let libraryData = await LibraryModel.findById({ _id: libraryId });
    if (!libraryData)
      return sendResponse(res, true, 200, "library content not found.");

    let contentBody = {
      type: libraryData.type,
      name: name ? name : libraryData.name,
      libraryType: libraryData.libraryType,
      libraryCategory: libraryData.libraryCategory,
      videoId: libraryData.videoId,
      coachComments: libraryData.coachComments,
      publicDescription: libraryData.publicDescription,
      createdBy: libraryData.createdBy,
      complexity: libraryData.complexity,
      destination: "my team",
    };

    let newContent = await LibraryModel.create(contentBody);

    let updateLibraryData = await TeamLibraryModel.create({
      teamIds: teamId,
      name: name ? name : newContent.name,
      libraryId: newContent._id,
      updatedAt: Date.now(),
    });

    if (updateLibraryData) {
      return sendResponse(
        res,
        true,
        200,
        "content added successfully.",
        updateLibraryData
      );
    } else {
      return sendResponse(res, false, 404, "Content not added.");
    }
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

const videoLookupStage = makeLookupUnwind(
  "videos",
  "videoId",
  "_id",
  "videoData",
  { preserveNullAndEmptyArrays: true }
);

const makeGroupBylibrary = makeLookupUnwind(
  "videos",
  "libraryData.videoId",
  "_id",
  "videoData",
  { preserveNullAndEmptyArrays: true }
);

function generateGroupStage(fieldName) {
  return {
    $group: {
      _id: `$libraryData.libraryCategory`,
      type: { $first: "$libraryData.type" },
      [fieldName]: {
        $push: {
          _id: "$videoData._id",
          videoUrl: replaceBallerapp("$videoData.videoUrl"),
          libraryId: "$libraryData._id",
          name: {
            $ifNull: ["$name", "$libraryData.name"],
          },
          thumbnailURL: {
            $ifNull: ["$videoData.thumbnailURL", ""],
          },
          complexity: "$libraryData.complexity",
        },
      },
      totalCount: { $sum: 1 },
    },
  };
}

const libraryProjectStage = {
  $project: {
    _id: 0,
    type: 1,
    libraryCategory: "$_id",
    videosData: {
      $cond: {
        if: { $isArray: "$videosData" },
        then: { $slice: ["$videosData", 10] },
        else: "$$REMOVE", // Remove the field if it doesn't exist
      },
    },
    videos: {
      $cond: {
        if: { $isArray: "$videos" },
        then: { $slice: ["$videos", 10] },
        else: "$$REMOVE", // Remove the field if it doesn't exist
      },
    },
    totalCount: 1,
  },
};

const sortStage = {
  $sort: {
    libraryCategory: 1,
  },
};

const librariesLookupStage = makeLookupUnwind(
  "libraries",
  "libraryId",
  "_id",
  "libraryData",
  { preserveNullAndEmptyArrays: true }
);

exports.getLibraryDataGropedByCategory = async (req, res, next) => {
  try {
    const validParams = req.validated;
    const sportId = validParams.sportId;
    let result;

    const organizationId = validParams.organizationId ?? null;
    const teamId = validParams.teamId ?? null;
    const profileId = validParams.profileId ?? null;

    result = await getSportCategoryLibrary(
      sportId,
      validParams.isPublicLibrary,
      organizationId,
      teamId,
      profileId
    );

    return sendResponse(
      res,
      true,
      200,
      "Sub-category libraries fetched successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.getLibraryFolders = async (req, res, next) => {
  try {
    const validParams = req.validated;
    let subCategoryLibraryId = validParams.sportCategoryId;
    const paginationOptions = {
      pageNumber: validParams.page,
      pageSize: validParams.size,
    };

    const organizationId = validParams.organizationId ?? null;
    const teamId = validParams.teamId ?? null;
    const profileId = validParams.profileId ?? null;
    const isPublic = !!validParams.isPublic;

    // If request comes with any ID for profile, team, organization or public, It means we have to retrieve the respectively sport category library
    if (organizationId || teamId || profileId || isPublic) {
      let libraryObj

      if(organizationId) {
        libraryObj = await getPrivateSportCategoryLibrary(subCategoryLibraryId, "org", organizationId)
      } else {
        if(teamId) {
          libraryObj = await getPrivateSportCategoryLibrary(subCategoryLibraryId, "team", teamId)
        } else {
          if(profileId) {
            libraryObj = await getPrivateSportCategoryLibrary(subCategoryLibraryId, "personal", profileId)
          } else {
            if(isPublic) {
              libraryObj = await getPublicSportCategoryLibrary(subCategoryLibraryId)
            }
          }
        }
      }

      subCategoryLibraryId = libraryObj?._id
    }

    const result = await getFoldersBySportCategoryLibrary(subCategoryLibraryId, paginationOptions);

    if (!result) throw new Error("An error occurred when fetching folders.");

    return sendResponse(
      res,
      true,
      200,
      "Folders fetched successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.getFolder = async (req, res, next) => {
  try {
    const validParams = req.params;
    const id = validParams.folderId;

    const result = await getFolderById(id);

    if (!result)
      throw new Error("An error occurred when fetching folder data.");

    return sendResponse(res, true, 200, "Folder fetched successfully.", result);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.getFile = async (req, res, next) => {
  try {
    const validParams = req.params;
    const id = validParams.fileId;

    const result = await getFileById(id);

    if (!result) throw new Error("An error occurred when fetching file data.");

    return sendResponse(res, true, 200, "File fetched successfully.", result);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.updateFile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const fileId = req.params.fileId;
    const fileUpdateData = req.validated;
    const fileToUpdate = await getFileWithLibraryInfo(fileId);

    if (!fileToUpdate) {
      return sendResponse(res, false, 404, "File not found");
    }

    const userProfiles = await getUserProfileIds(userId);
    const userTeamRole = await getUserTeamRole(
      userProfiles,
      fileToUpdate.sportSubCategory?.teamId
    );

    // Validate only creator of the file can edit it or the assigned coach (for team libraries)
    if (
      userProfiles.some(
        (profile) => profile === fileToUpdate.createdBy?.toString()
      ) ||
      userTeamRole?.role === roles.coach
    ) {
      const result = await updateFile(fileId, fileUpdateData);

      if (!result) {
        throw new Error("An error occurred when updating file data.");
      }

      return sendResponse(res, true, 200, "File updated successfully.", result);
    } else {
      return sendResponse(
        res,
        false,
        403,
        "You are not allowed to edit this file"
      );
    }
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.createFileOverview = async (req, res, next) => {
  try {
    const userId = req.user.id
    const newFileData = req.validated
    const currentUser = await getPlainUser(userId)

    // Setting createdBy in file object
    newFileData.createdBy = currentUser.defaultProfileId.toString()

    const result = await createFile(newFileData)

    if(!result) {
      throw new Error("An error occurred when creating the new file");
    }

    return sendResponse(
      res,
      true,
      200,
      "File created successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.getUploadContentFlowData = async (req, res, next) => {
  try {
    const query = req.query;
    const sportId = query.sportId;

    if(!sportId)
      return sendResponse(res, false, 400, "Sport ID is required.");

    const sportCategoryCatalog = await getSportCategoryCatalogBySport(sportId)
    const sportData = await getSportData(sportId)

    const result = {
      sportCategories: sportCategoryCatalog ?? [],
      folderSections: sportData?.availableFolderSections ?? [],
      sportEquipment: sportData?.availableEquipment ?? []
    }

    return sendResponse(
      res,
      true,
      200,
      "Data fetched successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
}

exports.getFoldersCatalog = async (req, res, next) => {
  try {
    const query = req.query;
    const sportCategoryId = query.sportSubcategoryId;

    if(!sportCategoryId)
      return sendResponse(res, false, 400, "Sport subcategory ID is required.");

    const result = await getFoldersCatalogBySportCategory(sportCategoryId);

    if (!result) throw new Error("An error occurred when fetching folder catalog.");

    return sendResponse(res, true, 200, "Folder catalog fetched successfully.", result);
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

exports.createEmptyFolder = async (req, res, next) => {
  try {
    const userId = req.user.id
    const newFolderData = req.validated
    const currentUser = await getPlainUser(userId)

    // Setting createdBy in file object
    newFolderData.createdBy = currentUser.defaultProfileId.toString()

    const result = await createPersonalEmptyFolder(newFolderData)

    if(!result) {
      throw new Error("An error occurred when creating the empty folder");
    }

    return sendResponse(
      res,
      true,
      200,
      "Folder created successfully.",
      result
    );
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

function replaceBallerapp(str) {
  return {
    $replaceOne: {
      input: str,
      find: "https://ballerapp.s3.us-east-2.amazonaws.com/",
      replacement: CDN,
    },
  };
}
