const cron = require("node-cron");
const {
  updateSessionsForPastGames,
} = require("../../helpers/scoreboard.helper");

// Cron expression: Run every 1 hour (at the start of the hour)
cron.schedule("0 * * * *", () => {
  updateSessionsForPastGames();
});

// //30 sec
// cron.schedule("*/50 * * * * *", () => {
//   updateSessionsForPastGames();
// });
