import express, { Router } from "express";
const router = Router();

import {
  validateSchema,
} from "../../common/middlewares/schema.middleware";
import {
  validateIdBody,
} from "../../common/middlewares/validateId.middleware";
import * as standingsController from "../../common/modules/standings/standings.controller";
import * as teamController from "../modules/teams/team.controller";
import {
  deactivateTeam,
  reactivateTeam
} from '../modules/teams/teamActivation'
import * as teamCommonController from "../../common/modules/teams/team.controller";
import * as chatGroupController from "../modules/chatGroups/chatGroup.controller";
import {
  standingsOverrideWinPercentageSchema,
} from "../../common/validationSchema/standings-schema";
import {
  teamValidation,
  updateTeamValidation,
  getTeamValidation,
  webTeamValidation,
  getGalleryImagesValidation,
  updateTeamRoleValidation,
  uploadGalleryImagesValidation,
  sendSmsAndPnTeamValidation,
} from "../validationSchema/team-schema";
import { authenticated } from "../middlewares/authenticated.middleware";

router.post(
  "/",
  authenticated,
  // authorize("admin", "coach"),
  teamValidation,
  teamController.teamCreate
);

router.post(
  "/clone",
  authenticated,
  teamValidation,
  teamController.teamClone
);

router.get("/", authenticated, teamController.getAllTeams);
router.get("/getTeamById", authenticated, teamController.getTeam);
router.get("/getTeams", authenticated, teamController.getTeams);
router.get(
  "/getTeamPlayersById",
  authenticated,
  teamController.getTeamPlayersById
);
router.get(
  "/getTeamMembersAndRelations",
  authenticated,
  teamController.getTeamMembersAndRelations
);
router.post(
  "/getTeamLeaderBoard",
  authenticated,
  teamController.getTeamLeaderBoard
);

router.get(
  "/getEventsForLeaderBoard",
  authenticated,
  teamController.getEventsForLeaderBoard
);
router.get("/getUserRoles", authenticated, teamController.getUserRoles);
router.get("/counts", authenticated, teamController.getTeamsCounts);
router.get("/getMyTeams", authenticated, teamController.getTeamByUserId); //For mobile app
router.get("/getMyHomeTeams", authenticated, teamController.getMyHomeTeams);
router.get(
  "/teamsChatDetails",
  authenticated,
  teamController.getMyteamsChatDetails
);
router.get(
  "/getUpdateTokenByTeamId",
  authenticated,
  teamController.getUpdateTokenByTeamId
); //For mobile app
router.put(
  "/update",
  authenticated,
  // authorize("admin", "coach"),
  updateTeamValidation,
  teamController.updateTeam
);
router.delete(
  "/delete/:id",
  authenticated,
  // authorize("admin", "coach"),
  getTeamValidation,
  teamController.deleteTeam
);
router.get(
  "/coachPlayers/:id",
  authenticated,
  teamController.getTeamCoachPlayers
);
router.get(
  "/teamdetails/:id",
  authenticated,
  teamController.getTeamCoachPlayersWebApp
);

router.get(
  "/getRostersAAU",
  authenticated,
  teamController.getTeamRostersAAUnumber
);

router.put(
  "/updateRostersAAU",
  authenticated,
  teamController.updateRostersAAUnumber
);
router.put(
  "/updatePendingTeamRole",
  authenticated,
  updateTeamRoleValidation,
  teamController.updatePendingTeamRole
);
router.get("/exports", authenticated, teamController.getTeamsExport);
router.get("/standings", authenticated, teamCommonController.getTeamStanding);
router.put(
  "/inviteTeamMembers",
  authenticated,
  teamController.inviteTeamMembers
);

router.put(
  "/updateGuestPlayerMobileNumber",
  authenticated,
  teamController.updateGuestPlayerMobileNumber
);
router.post("/joinTeam", authenticated, teamController.joinTeam);
router.post(
  "/joinTeamByTeamId",
  authenticated,
  teamController.joinTeamByTeamId
);

router.get(
  "/getInvitedTeamMembers",
  authenticated,
  teamController.getInvitedTeamMembers
);
router.get(
  "/getAllTeamsInvitations",
  authenticated,
  teamController.getAllTeamInvitations
);
router.put(
  "/acceptTeamInvitation",
  authenticated,
  teamController.acceptTeamInvitations
);
router.put(
  "/rejectTeamInvitation",
  authenticated,
  teamController.rejectTeamInvitations
);

router.get("/updateStatus", authenticated, teamController.updateTeamStatus);

router.post(
  "/saveChatGroup",
  authenticated,
  chatGroupController.saveChatGroups
);

// router.post("/createLeagueGroupsForExistingEvents",chatGroupController.createLeagueGroupsForExistingEvents)
router.post(
  "/createTeam/web",
  authenticated,
  webTeamValidation,
  teamController.createTeamWebApp
);

router.post(
  "/createWebGroup",
  authenticated,
  chatGroupController.createWebGroup
);

router.get(
  "/standings/byEvent",
  authenticated,
  teamCommonController.getTeamStandingByEvent
); // used in web app

router.post(
  "/standings/overrideWinPercentage",
  authenticated,
  validateIdBody("eventId"),
  validateIdBody("teamId"),
  validateSchema(standingsOverrideWinPercentageSchema),
  standingsController.overrideWinPercentage
);

router.get("/searchNcaTeam", authenticated, teamController.searchNcaTeam);
router.get("/searchNbaTeam", authenticated, teamController.searchNbaTeam);
router.put(
  "/uploadGalleryImages",
  authenticated,
  uploadGalleryImagesValidation,
  teamController.uploadGalleryImages
);
router.delete(
  "/deleteGalleryImages",
  authenticated,
  uploadGalleryImagesValidation,
  teamController.deleteGalleryImages
);
router.get(
  "/getGalleryImages",
  authenticated,
  getGalleryImagesValidation,
  teamController.getGalleryImages
);
router.post(
  "/sendSmsToPendingTeamMembers",
  authenticated,
  sendSmsAndPnTeamValidation,
  teamController.sendSmsToPendingTeamMembers
);
router.put("/updateTeamRole", authenticated, teamController.updateTeamRole);
router.get(
  "/filterTeamMembers",
  authenticated,
  teamController.filterTeamMembers
);

// send SMS to coaches who have not paid to event yet
router.post(
  "/paidAlertToEventCoaches",
  authenticated,
  teamController.paidAlertToEventCoaches
);

router.get(
  "/getSelectedDivisonTeams",
  authenticated,
  teamController.getSelectedDivisonTeams
);

router.put(
  "/inviteToAllBallReminder",
  authenticated,
  teamController.inviteToAllBallReminder
);

router.get("/coachlist", authenticated, teamController.getCoachList);

router.post(
  "/registerbyteamcode/web",
  authenticated,
  // webTeamValidation,
  teamController.registerByTeamCode
);

router.put(
  "/updatePendingTeamRole",
  authenticated,
  updateTeamRoleValidation,
  teamController.updatePendingTeamRole
);

router.post(
  "/web/registerTeamByIdInEvent/:eventId",
  authenticated,
  webTeamValidation,
  teamController.registerTeamByIdInEvent
);

router.post(
  "/findWithCoachNumber",
  authenticated,
  teamController.findWithCoachNumber
);

router.get("/getAudienceType", authenticated, teamController.getAudienceType);

// update registration event
router.put(
  "/updateRegistrationEventTeam",
  authenticated,
  teamController.updateRegistrationEvent
);

router.post(
  "/createDynamicGroupForAnnouncements",
  authenticated,
  teamController.createDynamicGroupForAnnouncements
);

router.get(
  "/listonscheduler",
  authenticated,
  teamController.getTeamListForSchedulerPage
);
router.get(
  "/getAllMergeRequest",
  authenticated,
  teamController.getAllMergeRequest
);
router.get(
  "/getTeamMembersToMerge",
  authenticated,
  teamController.getTeamMembersToMerge
);
router.get("/getMergeDetails", authenticated, teamController.getMergeDetails);

router.post(
  "/addmembertowebgroupchats",
  authenticated,
  teamController.addMemberToWebGroupchats
);

router.get(
  "/tournamentPotentialGames",
  authenticated,
  teamCommonController.getTournamentPotentialGamesStored
);

module.exports = router;

router.get(
  "/web/event/:eventId",
  authenticated,
  teamController.getTeamsByEventId
);

router.put(
  "/:id/deactivate",
  authenticated,
  deactivateTeam
)

router.put(
  "/:id/reactivate",
  authenticated,
  reactivateTeam
)

router.get("/web/events", authenticated, teamController.getTeamsByEventIds);
