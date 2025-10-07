const insert = require("./insert");
const select = require("./select");
const update = require("./update");
const deleteFn = require("./delete");

class BracketsMongoStorage {
  changeHistory;

  constructor() {
    this.resetChangeHistory();
  }

  resetChangeHistory() {
    this.changeHistory = {
      game: [],
      scheduleGame: [],
    };
  }

  async insert(table, arg) {
    return insert(table, arg);
  }

  async select(table, arg) {
    return select(table, arg);
  }

  async update(table, arg, value) {
    return update(this, table, arg, value);
  }

  async delete(table, filter) {
    return deleteFn(table, filter);
  }
}

module.exports = BracketsMongoStorage;
