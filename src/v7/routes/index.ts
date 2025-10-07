import { Router, Request } from "express"
import calendarRoutes from "../../common/routes/calendar.route"

const router = Router();

export interface ValidatedRequest extends Request {
  validated?: any;
  user?: any
  files?: any
  apiRequestFrom?:string
  defaultProfileId?:string
}


router.use("/auth", require("./auth.route"));
router.use("/superAdmin", require("./superAdmin.route"));
router.use("/team", require("./team.route"));
router.use("/division", require("./division.route"));
router.use("/venue", require("./venue.route"));
router.use("/court", require("./court.route"));
router.use("/event", require("./event.route"));
router.use("/staff", require("./staff.route"));
router.use("/coach", require("./coach.route"));
router.use("/player", require("./player.route"));
router.use("/upload", require("./upload.route"));
router.use("/coach/event", require("./coachEvent.route"));
router.use("/coach/leaderboard", require("./leaderboard.route"));
router.use("/game/", require("./game.route"));
router.use("/schedule", require("./schedule.route"));
router.use("/userDetails", require("./userDetails.route"));
router.use("/eventSchedule", require("./eventSchedule.route"));
router.use("/eventsgamescheduler", require("./eventsgamescheduler.route"));
router.use("/scoreboard", require("./scoreboard.route"));
router.use("/organization", require("./organization.route"));
router.use("/rating", require("./rating.route"));
router.use("/livestream", require("./livestream.route"));
router.use("/clipBuilder", require("./clipBuilder.route"));
router.use("/library", require("./library.route"));
router.use("/fan", require("./fan.route"));
router.use("/eventHighlighter", require("./eventHighlighter.route"));
router.use("/actionlog", require("./actionLog.route"));
router.use("/offline", require("./offline.route"));
router.use("/partner", require("./partner.route"));
router.use("/availability", require("./availability.route"));
router.use("/notifications", require("./notificationPreference.route"));


router.use("/bracket", require("../../common/routes/bracket.route"));
router.use("/pools", require("../../common/routes/pools.route"));
router.use("/schedulegame", require("../../common/routes/schedulegame.route"));
router.use("/calendar", calendarRoutes);

router.use("/apiVersion", require("../../common/routes/apiVersion.route"));
router.use("/debugging", require("../../common/routes/debugging.route"));
router.use("/settings", require("../../common/routes/settings.route"));
router.use("/video", require("../../common/routes/video.route"));
router.use("/sport", require("./sport.route"));

export default router;
