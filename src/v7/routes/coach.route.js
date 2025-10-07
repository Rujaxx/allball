const express = require("express");
const router = express.Router();
const coachController = require("../modules/coach/coach.controller");
const { getCoachValidation } = require("../validationSchema/coach-schema");

router.get("/", coachController.getAllCoaches);
router.get("/:id", getCoachValidation, coachController.getCoach);

module.exports = router;
