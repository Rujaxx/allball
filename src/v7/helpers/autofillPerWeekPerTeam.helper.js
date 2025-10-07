const moment = require("moment");
const ScheduleGamesModel =
  require("../modules/schedulegames/schedulegames.model").default;

// get first and last week of days by given date which will
// consider sunday is first daya nd saturday is last day
function getStartEndWeekDate(givenDate) {
  if (typeof givenDate === "string") {
    if (givenDate.endsWith("z")) {
      givenDate = givenDate.substring(0, givenDate.length - 1);
    }
  }
  if (typeof givenDate !== "string") {
    givenDate = givenDate.toISOString().split("T")[0];
  }
  let currentDate = moment(givenDate);
  let weekStart = currentDate.clone().startOf("isoWeek");

  let weekEnd = currentDate.clone().endOf("isoWeek");
  return [weekStart.format("YYYY-MM-DD"), weekEnd.format("YYYY-MM-DD")];
}

// This function will return tru and false if both temams have less than equal to perweek count
async function checkPerWeekPerTeamMatch(
  givenDate,
  eventId,
  teamsData,
  perWeekPerTeamRestrictionCount
) {
  let weekStartEndateDate = getStartEndWeekDate(givenDate); // eg: '2022-12-15';
  let startDate = new Date(weekStartEndateDate[0]);
  let endDate = new Date(weekStartEndateDate[1]);
  const totalGames = await ScheduleGamesModel.find({
    eventid: eventId,
    date: { $gte: startDate, $lte: endDate },
    "teams.teamid": { $in: [teamsData[0], teamsData[1]] },
    isPracticeGame: false,
    isMoved: false,
  })
    .select("teams")
    .lean();

  const teamA = totalGames.filter(
    (game) =>
      game.teams[0].teamid.toString() === teamsData[0] ||
      game.teams[1].teamid.toString() === teamsData[0]
  );
  const teamB = totalGames.filter(
    (game) =>
      game.teams[0].teamid.toString() === teamsData[1] ||
      game.teams[1].teamid.toString() === teamsData[1]
  );
  if (
    teamA.length >= perWeekPerTeamRestrictionCount ||
    teamB.length >= perWeekPerTeamRestrictionCount
  ) {
    return true;
  } else {
    return false;
  }
}

async function perWeekRestriction({
  givenDate,
  eventId,
  teamsData,
  perWeekPerTeamRestrictionCount,
  condition = {},
  schedule = true,
  gridCheck = false,
}) {
  // true if new matches is being scheduled
  let weekStartEndateDate = getStartEndWeekDate(givenDate); // eg: '2022-12-15';
  let startDate = new Date(weekStartEndateDate[0]);
  let endDate = new Date(weekStartEndateDate[1]);
  const teamA = await ScheduleGamesModel.find({
    eventid: eventId,
    date: { $gte: startDate, $lte: endDate },
    "teams.teamid": teamsData[0],
    isPracticeGame: false,
    ...condition,
  })
    .select("_id")
    .lean();

  const teamB = await ScheduleGamesModel.find({
    eventid: eventId,
    date: { $gte: startDate, $lte: endDate },
    "teams.teamid": teamsData[1],
    isPracticeGame: false,
    ...condition,
  })
    .select("_id")
    .lean();
  if (gridCheck) {
    if (
      teamA.length >= perWeekPerTeamRestrictionCount &&
      teamB.length >= perWeekPerTeamRestrictionCount
    ) {
      return { pass: true, games: teamB.concat(teamA), teams: teamsData };
    } else if (teamA.length >= perWeekPerTeamRestrictionCount) {
      return { pass: true, games: teamA, teams: [teamsData[0]] };
    } else if (teamB.length >= perWeekPerTeamRestrictionCount) {
      return { pass: true, games: teamB, teams: [teamsData[1]] };
    } else {
      return { pass: false, games: [], teams: [] };
    }
  }
  if (schedule) {
    if (
      teamA.length > perWeekPerTeamRestrictionCount &&
      teamB.length > perWeekPerTeamRestrictionCount
    ) {
      return { pass: true, games: teamB.concat(teamA), teams: teamsData };
    } else if (teamA.length > perWeekPerTeamRestrictionCount) {
      return { pass: true, games: teamA, teams: [teamsData[0]] };
    } else if (teamB.length > perWeekPerTeamRestrictionCount) {
      return { pass: true, games: teamB, teams: [teamsData[1]] };
    } else {
      return { pass: false, games: [], teams: [] };
    }
  }
  if (
    teamA.length <= perWeekPerTeamRestrictionCount &&
    teamB.length <= perWeekPerTeamRestrictionCount
  ) {
    return { pass: true, games: teamB.concat(teamA) };
  } else {
    return { pass: false, games: [] };
  }
}

function perWeekAssistantHepler({
  givenDate,
  teamsData,
  perWeekPerTeamRestrictionCount,
  totalScheduleGames,
  gridCheck = true,
  schedule = true,
}) {
  let comparator = ">="; // for gridcheck
  if (!gridCheck && schedule) {
    // for schedulegame
    comparator = ">";
  }
  if (!schedule && !gridCheck) {
    // for Delete
    comparator = "<=";
  }
  // true if new matches is being scheduled
  let weekStartEndateDate = getStartEndWeekDate(givenDate); // eg: '2022-12-15';
  let startDate = new Date(weekStartEndateDate[0]);
  let endDate = new Date(weekStartEndateDate[1]);
  let teamA = totalScheduleGames.filter((game) => {
    if (
      !game.isPlaceholder &&
      new Date(game.date) >= new Date(startDate) &&
      new Date(game.date) <= new Date(endDate) &&
      (game.teams[0].teamid == teamsData[0] ||
        game.teams[1].teamid == teamsData[0])
    ) {
      return game;
    }
  });
  let teamB = totalScheduleGames.filter((game) => {
    if (
      !game.isPlaceholder &&
      new Date(game.date) >= new Date(startDate) &&
      new Date(game.date) <= new Date(endDate) &&
      (game.teams[0].teamid == teamsData[1] ||
        game.teams[1].teamid == teamsData[1])
    ) {
      return game;
    }
  });
  if (
    eval(teamA.length + comparator + perWeekPerTeamRestrictionCount) &&
    eval(teamB.length + comparator + perWeekPerTeamRestrictionCount)
  ) {
    return { pass: true, games: teamB.concat(teamA), teams: teamsData };
  } else if (eval(teamA.length + comparator + perWeekPerTeamRestrictionCount)) {
    return { pass: true, games: teamA, teams: [teamsData[0]] };
  } else if (eval(teamB.length + comparator + perWeekPerTeamRestrictionCount)) {
    return { pass: true, games: teamB, teams: [teamsData[1]] };
  } else {
    return { pass: false, games: [], teams: [] };
  }
}

function getPerWeekGames({ givenDate, totalScheduleGames }) {
  // true if new matches is being scheduled
  let weekStartEndateDate = getStartEndWeekDate(givenDate); // eg: '2022-12-15';
  let startDate = new Date(weekStartEndateDate[0]);
  let endDate = new Date(weekStartEndateDate[1]);
  let givenWeekGames = totalScheduleGames.filter((game) => {
    if (
      new Date(game.date) >= new Date(startDate) &&
      new Date(game.date) <= new Date(endDate)
    ) {
      return game;
    }
  });
  return givenWeekGames;
}

module.exports = {
  checkPerWeekPerTeamMatch,
  perWeekRestriction,
  perWeekAssistantHepler,
  getStartEndWeekDate,
  getPerWeekGames,
};
