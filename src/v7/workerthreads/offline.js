/* eslint-disable no-console */
const { parentPort } = require("worker_threads");
const dbConfig = require("../config/db.config");
const logger = require("../../../app-config/utills/winston.util");
const profileModel = require("../modules/profile/profile.modal");
const moment = require("moment-timezone");
const offlineModel = require("../modules/offline/offline.model").default;
const { S3Client, DeleteObjectCommand } = require("@aws-sdk/client-s3");

const {
  S3_ACCESS_KEY,
  S3_BUCKET_REGION,
  S3_BUCKET,
  S3_SECRET_ACCESS_KEY,
} = require("../config/s3.config");
const {
  bucket1Controller,
  bucket3Controller,
} = require("../modules/offline/offline.controller");
const config = {
  region: S3_BUCKET_REGION,
  credentials: {
    accessKeyId: S3_ACCESS_KEY,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
  },
};

const client = new S3Client(config);

const getAllBucketsData = async (profile) => {
  try {
    const data = await Promise.all([
      bucket1Controller({
        user: {
          id: profile._id.toString(),
          name: profile.name,
          phone: profile.accountDetails.phone,
        },
        query: {
          userId: profile._id.toString(),
          stringResponse: true,
          callFrom: "cron",
          oldVersion: profile.profileOfflineDetails?.urlVersion,
        },
        route: {
          path: "/getOfflineData/bucket1",
        },
        headers: {
          timezone: profile.accountDetails.timezone
            ? profile.accountDetails.timezone.value
            : "America/Boise",
          offset: profile.accountDetails.timezone
            ? profile.accountDetails.timezone.offset
            : -6,
        },
      }),

      // commenting out as per Wes request
      // bucket2Controller({
      //   user: {
      //     id: profile._id.toString(),
      //     name: profile.name,
      //     phone: profile.accountDetails.phone,
      //   },
      //   query: {
      //     userId: profile._id.toString(),
      //     stringResponse: true,
      //     callFrom: "cron",
      //     oldVersion: profile.profileOfflineDetails?.urlVersion,
      //   },
      //   route: {
      //     path: "/getOfflineData/bucket2",
      //   },
      //   headers: {
      //     timezone: profile.accountDetails.timezone
      //       ? profile.accountDetails.timezone.value
      //       : "America/Boise",
      //     offset: profile.accountDetails.timezone
      //       ? profile.accountDetails.timezone.offset
      //       : -6,
      //   },
      // }),
      bucket3Controller({
        user: {
          id: profile._id.toString(),
          name: profile.name,
          phone: profile.accountDetails.phone,
        },
        query: {
          userId: profile._id.toString(),
          stringResponse: true,
          callFrom: "cron",
          oldVersion: profile.profileOfflineDetails?.urlVersion,
        },
        route: {
          path: "/getOfflineData/bucket3",
        },
        headers: {
          timezone: profile.accountDetails.timezone
            ? profile.accountDetails.timezone.value
            : "America/Boise",
          offset: profile.accountDetails.timezone
            ? profile.accountDetails.timezone.offset
            : -6,
        },
      }),
    ]).then((result) => {
      return result;
    });
    return {
      bucketUrl1: data[0]?.url,
      bucketUrl3: data[1]?.url,
      urlVersion: data[0]?.urlVersion,
    };
  } catch (err) {
    logger.error("Error cron getAllBucketsData:", err);
  }
};

async function deleteFile(url) {
  const deleteObjectCommand = new DeleteObjectCommand({
    Bucket: S3_BUCKET,
    Key: url,
  });

  await client.send(deleteObjectCommand);
  return true;
}

function chunkArray(array, numberOfChunks) {
  const chunkSize = Math.ceil(array.length / numberOfChunks);
  const chunks = [];

  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }

  return chunks;
}

const createOfflineData = async (allProfiles) => {
  try {
    let allProfileIds = [];
    for (let profile of allProfiles) {
      let result;
      if (profile.profileOfflineDetails) {
        //get last version from offlineUrlVersions array
        let lastUpdatedDate = profile.profileOfflineDetails.createdAt;
        if (
          moment(new Date(lastUpdatedDate)).format("YYYY-MM-DD") <
          moment().format("YYYY-MM-DD")
        ) {
          result = await getAllBucketsData(profile);
        }
      } else {
        result = await getAllBucketsData(profile);
      }
      if (
        result &&
        typeof result.bucketUrl1 === "string" &&
        result.bucketUrl1.trim() !== "" &&
        // typeof result.bucketUrl2 === "string" &&
        // result.bucketUrl2.trim() !== "" &&
        typeof result.bucketUrl3 === "string" &&
        result.bucketUrl3.trim() !== ""
      ) {
        await offlineModel.create({
          profileId: profile._id,
          bucketUrl1: result.bucketUrl1,
          bucketUrl2: profile?.profileOfflineDetails?.bucketUrl2 || "",
          bucketUrl3: result.bucketUrl3,
          urlVersion: result.urlVersion,
        });

        parentPort.postMessage({
          ...result,
          profileId: profile._id.toString(),
          callFrom: "offlineCron",
        });
        allProfileIds.push(profile._id);
      } else {
        logger.error(
          `workerthreads.offline.createOfflineData : Error creating file for: ${profile._id}`
        );
      }
    }

    //delete 5 days older data from s3
    const allOlderVersions = await offlineModel
      .find({
        profileId: { $in: allProfileIds },
        createdAt: { $lt: new Date(moment().subtract(5, "days")) },
      })
      .lean();

    for (let data of allOlderVersions) {
      deleteFile(data.bucketUrl1);
      // deleteFile(data.bucketUrl2);
      deleteFile(data.bucketUrl3);
    }
    await offlineModel.deleteMany({
      _id: { $in: allOlderVersions.map((data) => data._id) },
    });

    logger.info("Offline Data created successfully.");
    return true;
  } catch (err) {
    logger.error("Error cron createOfflineData:", err.stack);
  }
};

const createAllProfilesData = async (condition) => {
  try {
    let allProfiles = await profileModel.aggregate([
      {
        $match: {
          ...condition,
        },
      },
      {
        $lookup: {
          from: "offlines",
          localField: "_id",
          foreignField: "profileId",
          as: "profileOfflineDetails",
          pipeline: [
            {
              $sort: {
                createdAt: -1,
              },
            },
            {
              $limit: 1,
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$profileOfflineDetails",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "accountId",
          foreignField: "_id",
          as: "accountDetails",
          pipeline: [
            {
              $match: {
                isDelete: false,
                phone: { $exists: true, $ne: "" },
                updatedAt: { $gt: new Date(moment().subtract(1, "months")) },
              },
            },
            {
              $project: {
                phone: 1,
                timezone: 1,
              },
            },
          ],
        },
      },
      {
        $unwind: {
          path: "$accountDetails",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $sort: {
          //to get those profiles first, whose offline data not created from long time but its active user (logged in under past one month)
          "profileOfflineDetails.createdAt": 1,
        },
      },
    ]);
    console.log("All offline profiles fetch--->", allProfiles.length);
    const priorityProfiles = new Set([
      "661ee91fae61365382ea5206",
      "640253b492549ff3655165c1",
      "64a5e143539b486510d97bf0",
      "65a83ab2f4da3fcc01feca3e",
    ]);
    for (let profile of allProfiles) {
      if (priorityProfiles.has(profile._id.toString())) {
        allProfiles.unshift(profile);
        priorityProfiles.delete(profile._id.toString());
      }
    }

    const chunkSize = 2; //number of sub-arrays to split main allProfiles array;
    if (allProfiles.length < chunkSize) {
      createOfflineData(allProfiles);
    } else {
      const chunks = chunkArray(allProfiles, chunkSize);
      for (let chunk of chunks) {
        createOfflineData(chunk);
      }
    }
  } catch (err) {
    logger.error("Error cron getAllProfiles:", err);
  }
};

async function makeDBConnection(connectionString) {
  try {
    const mongoose = require("mongoose");
    const logger = require("../../../app-config/utills/winston.util");

    // mongo db connection
    mongoose.connect(connectionString);
    const dbConn = mongoose.connection;
    dbConn.on("error", () => {
      logger.error("Mongodb connection error");
    });
    dbConn.once("open", function () {
      logger.info(
        `Offline cron mongodb connected successfully | Env: production_clone`
      );
    });
  } catch (err) {
    logger.error("Offline cron DB connection error:", err);
  }
}

async function execute() {
  console.log("offline worker thread");
  await makeDBConnection(dbConfig.OFFLINE_DB_CONNECTION);
  createAllProfilesData({
    isDelete: false,
  });
}

execute().then((result) => parentPort.postMessage(result));
