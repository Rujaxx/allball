/* eslint-disable no-console */
const { parentPort } = require("worker_threads");
const dbConfig = require("../config/db.config");
const {
  bucket2EventsController,
} = require("../modules/offline/offline.controller");

const logger = require("../../../app-config/utills/winston.util");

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
  // making connection with main db
  logger.info("bucket2Events workerthread started");
  await makeDBConnection(dbConfig.OFFLINE_DB_CONNECTION);
  bucket2EventsController({
    query: {
      stringResponse: true,
      callFrom: "cron",
      showGame: true,
    },
    route: {
      path: "/getOfflineData/bucket2",
    },
    headers: {
      timezone: "America/Boise",
      offset: -6,
    },
  });
}

execute().then((result) => parentPort.postMessage(result));
