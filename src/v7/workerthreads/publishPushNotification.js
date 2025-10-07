const { workerData, parentPort } = require("worker_threads");
const {
  getFcmTokens,
  sendScheduleGamePNs,
} = require("../helpers/publishGames.helper");
const { notificationTeamName } = require("../common/helpers/string-utils");

const games = JSON.parse(workerData.games);
const isBracketCall = JSON.parse(workerData.isBracketCall);

async function execute(games, isBracketCall) {
  let pnCount = 0;
  for (let game of games) {
    let fcmData = await getFcmTokens(game);
    let homeTeamName = game.homeTeamData
      ? notificationTeamName(
          game.homeTeamData.appTeamName,
          game.homeTeamData.eventTeamName
        )
      : "";
    let awayTeamName = game.awayTeamData
      ? notificationTeamName(
          game.awayTeamData.appTeamName,
          game.awayTeamData.eventTeamName
        )
      : "";

    await sendScheduleGamePNs(
      fcmData,
      game,
      homeTeamName,
      awayTeamName,
      isBracketCall
    );

    pnCount++;
  }
  return pnCount;
}

execute(games, isBracketCall).then((result) => parentPort.postMessage(result));
