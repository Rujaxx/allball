import express, { Router } from "express";
const router = Router()

const {
  authenticated,
} = require("../../v7/middlewares/authenticated.middleware");

import { validateIdQuery } from "../middlewares/validateId.middleware";
import * as calendarController from "../../common/modules/calendar/calendar.controller";

router.get(
  "/",
  authenticated,
  validateIdQuery("userId"),
  calendarController.getCalendarForUser
);


router.delete(
  "/",
  authenticated,
  calendarController.unsubscribeFromGoogleCalendar
);


export default router;
