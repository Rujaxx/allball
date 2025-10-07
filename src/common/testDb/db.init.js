const dropMongoDatabaseAfterTest = false;
require("dotenv").config();
const mongoose = require("mongoose");

const initDatabase = async () => {
  try {
    const dbName = "e2e_test_db_" + generateFormattedDate();
    let mongoDbUrl = addDatabaseToConnectionString(
      "mongodb://127.0.0.1:27017",
      dbName
    );

    if (!isSafe(mongoDbUrl)) {
      // Should not create new database if it is not safe
      return;
    }

    process.env.MONGO_CONNECTION_STRING = mongoDbUrl; //Updating ENV MONGO_CONNECTION_STRING

    return { mongoDbUrl, dbName };
  } catch (error) {
    throw new Error(error);
  }
};

const clearDatabase = async (connectionUri) => {
  try {
    if (dropMongoDatabaseAfterTest && isSafe(connectionUri)) {
      let DBconnection = await mongoose.connect(connectionUri);
      await DBconnection.connection.db.dropDatabase();
    }
  } catch (error) {
    throw new Error(error);
  }
};

const generateFormattedDate = () => {
  const currentDate = new Date();
  const year = currentDate.getFullYear();
  const month = String(currentDate.getMonth() + 1).padStart(2, "0");
  const date = String(currentDate.getDate()).padStart(2, "0");
  const hours = String(currentDate.getHours()).padStart(2, "0");
  const minutes = String(currentDate.getMinutes()).padStart(2, "0");
  const seconds = String(currentDate.getSeconds()).padStart(2, "0");
  const ms = String(currentDate.getMilliseconds()).padStart(2, "0");

  const formattedDate = `${year}_${month}_${date}-${hours}-${minutes}-${seconds}-${ms}`;

  return formattedDate;
};

const addDatabaseToConnectionString = (connectionString, newDbName) => {
  const url = new URL(connectionString);

  const pathname = url.pathname;
  const updatedPathname = `${pathname}/${newDbName}`;

  url.pathname = updatedPathname;

  return url.toString();
};

function isSafe(url) {
  return (
    (url?.includes("localhost") || url?.includes("127.0.0.1")) &&
    !url?.includes("allball") //allball name should not include in mogodb connection URL
  );
}

module.exports = {
  initDatabase,
  generateFormattedDate,
  addDatabaseToConnectionString,
  clearDatabase,
};
