const { seederSaveUserData } = require("../modules/userAuth/auth.controller");
const { seederSaveStaffData } = require("../modules/staff/staff.controller");
//const { seederSaveCoachData } = require('../modules/coach/coach.controller')
const {
  seederSaveCoachEventData,
} = require("../modules/coachEvent/coachEvent.controller");
const {
  seederSaveDivisionData,
} = require("../modules/division/division.controller");
const { seederSaveEventData } = require("../modules/event/event.controller");
const { seederSaveCourtData } = require("../modules/court/court.controller");
const { seederSaveVenueData } = require("../modules/venue/venue.controller");
const { seederSaveGameData } = require("../modules/game/game.controller");
const { seederSaveTeamData } = require("../modules/teams/team.controller");
const {
  seederSaveEventRegisterData,
} = require("../modules/eventRegistration/eventRegistration.controller");
const {
  seederSaveScheduleGameData,
} = require("../modules/schedulegames/schedulegames.controller");
const { seederSaveFanPoint } = require("../modules/fan/fanPoint.controller");
const {
  seederSaveSportData,
} = require("../modules/scoreboard/scoreboard.controller");
const {
  seederSavestatTypeData,
} = require("../modules/scoreboard/scoreboard.controller");
const {
  seederSavecategoryData,
} = require("../modules/scoreboard/scoreboard.controller");

const {
  seederSaveNotificationTemplates,
} = require("../modules/userAuth/auth.controller");
const {
  seederSaveGroupData,
} = require("../modules/scoreboard/scoreboard.controller");

const {
  seederSaveDefaultMusic,
} = require("../modules/clipBuilder/clipBuilder.controller");

const {
  seederSaveDocumentTypeData,
} = require("../modules/userDocument/requirementType.controller");
// async function seedRequirementSetupData() {
//   try {
//     const records = await DocumentTypeModel.countDocuments();
//     if (records == 0) {
//       await DocumentTypeModel.insertMany(requirementSetupData);
//     }
//   } catch (err) {
//     // eslint-disable-next-line no-console
//     console.log("err for seeding requirementSetupData", err);
//   }
// }

async function initServer() {
  await seederSaveUserData();
  await seederSaveStaffData();
  //   await seederSaveCoachData();
  await seederSaveCoachEventData();
  await seederSaveDivisionData();
  await seederSaveEventData();
  await seederSaveCourtData();
  await seederSaveVenueData();
  await seederSaveGameData();
  await seederSaveTeamData();
  await seederSaveEventRegisterData();
  await seederSaveScheduleGameData();
  await seederSaveSportData();
  await seederSavestatTypeData();
  // await seederSavestatData();
  await seederSavecategoryData();
  await seederSaveDocumentTypeData();
  await seederSaveFanPoint();
  await seederSaveGroupData();
  // await seederSportSettings();
  await seederSaveNotificationTemplates();
  await seederSaveDefaultMusic();
  // await seedRequirementSetupData();
}

module.exports = {
  initServer,
};
