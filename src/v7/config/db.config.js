module.exports = Object.freeze({
  DB_CONNECTION: process.env.MONGO_CONNECTION_STRING,
  OFFLINE_DB_CONNECTION: process.env.OFFLINE_DB_CONNECTION_STRING,
});
