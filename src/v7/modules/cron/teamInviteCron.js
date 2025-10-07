/* eslint-disable no-console */
const cron = require("node-cron");
const { getPast24HrsInvites } = require("../../helpers/24HrsReminder");
const {
  getPast48HrsInvites,
  requirements48Hours,
} = require("../../helpers/48HrsReminder");
const { getPast144HrsInvites } = require("../../helpers/144HrsReminder");
const {
  oneDayPriorRequirementReminder,
} = require("../../helpers/24HrsPriorRequirementReminder");
const {
  getRemindersForTeamEventsCreatedToday,
  getRemindersForTeamEventsHappeningTomorrow,
  getRemindersForTeamEventsHappeningYesterday,
} = require("../../helpers/dripCampaignReminders");

// cron at 0 min (after every hour)
cron.schedule("0 * * * *", () => {
  getPast24HrsInvites();
  getPast48HrsInvites();
  getPast144HrsInvites();
});

// // 9:00 PM mountain time
cron.schedule("0 3 * * *", () => {
  getRemindersForTeamEventsCreatedToday();
});

// // 8:00 AM mountain time
cron.schedule("0 14 * * *", () => {
  getRemindersForTeamEventsHappeningTomorrow();
});

// // 9:00 AM mountain time
cron.schedule("0 15 * * *", () => {
  getRemindersForTeamEventsHappeningYesterday();
});

// cron at 00:00 everyday
cron.schedule("0 0 * * *", () => {
  oneDayPriorRequirementReminder();
  requirements48Hours();
});
