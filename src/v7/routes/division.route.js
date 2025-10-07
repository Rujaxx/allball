const express = require("express");
const router = express.Router();
const divisionController = require("../modules/division/division.controller");

const {
  updateDivisionValidation,
} = require("../validationSchema/division-schema");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.post("/addDivision", authenticated, divisionController.addDivision);
router.get("/getAllDivisions", authenticated, divisionController.getDivisions);
router.get(
  "/exports/:eventId",
  authenticated,
  divisionController.exportsDivisions
);

router.get(
  "/getDivisionById/:id",
  authenticated,
  divisionController.getDivisionById
);
router.post(
  "/deleteDivision/:id",
  authenticated,
  divisionController.deleteDivision
);
router.post(
  "/updateDivision/:id",
  authenticated,
  updateDivisionValidation,
  divisionController.updateDivision
);

router.get(
  "/web/events",
  authenticated,
  divisionController.getDivisionPoolsTeams
);

router.delete("/deleteemptydivisions/:eventid", authenticated, divisionController.deleteEmptyDivisions);

module.exports = router;
