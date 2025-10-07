const cron = require("node-cron");
const { updateChatGroups } = require("../../helpers/updateChatGroups.helper");

cron.schedule("0 6 * * *", () => {
  updateChatGroups();
});
