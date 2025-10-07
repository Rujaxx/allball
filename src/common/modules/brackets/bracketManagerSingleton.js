const BracketsMongoStorage = require("./brackets-mongo-storage");
const { BracketsManager } = require("brackets-manager");

const storage = new BracketsMongoStorage();
const manager = new BracketsManager(storage, false);

module.exports = manager;
