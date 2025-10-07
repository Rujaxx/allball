const express = require("express");
const router = express.Router();

const {
  authenticated,
} = require("../../v7/middlewares/authenticated.middleware");
const {
  validateIdParam,
  validateIdBody,
} = require("../middlewares/validateId.middleware");
const { validateSchema } = require("../middlewares/schema.middleware");

const poolController = require("../modules/pools/pool.controller");
const {
  addPoolSchema,
  addTeamInPoolSchema,
  patchPoolSchema,
} = require("../validationSchema/pool-schema");

router.post(
  "/web/createPool",
  authenticated,
  validateSchema(addPoolSchema),
  validateIdBody("divisionId"),
  validateIdBody("eventId"),
  poolController.createPool
);

router.post(
  "/web/addTeamInPool",
  authenticated,
  validateSchema(addTeamInPoolSchema),
  validateIdBody("sourcePoolId", true),
  validateIdBody("destinationPoolId"),
  validateIdBody("teamId"),
  poolController.addTeamInPool
);

router.get(
  "/byEvent/:eventId",
  authenticated,
  validateIdParam("eventId"),
  poolController.getPoolsByEvent
);

router.get(
  "/web/getAllPoolTeams/:divisionId",
  authenticated,
  validateIdParam("divisionId"),
  poolController.getAllPoolTeamsByDivision
);

router.get(
  "/web/getPoolDataById/:poolId",
  authenticated,
  validateIdParam("poolId"),
  poolController.getPoolDataById
);

router.patch(
  "/:id",
  authenticated,
  validateIdParam("id"),
  validateSchema(patchPoolSchema),
  poolController.patchPool
);

router.delete(
  "/:id",
  authenticated,
  validateIdParam("id"),
  poolController.deletePool
);

module.exports = router;
