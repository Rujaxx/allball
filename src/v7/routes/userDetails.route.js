const express = require("express");
const router = express.Router();
const userDetailsController = require("../modules/userDetails/userDetails.controller");
const {
  deleteDocumentValidation,
  uploadDocumentValidation,
  leaveTeamValidation,
} = require("../validationSchema/userDetails-schema");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.get("/", authenticated, userDetailsController.getUserDetail);
router.get(
  "/getUserMissingProfile",
  authenticated,
  userDetailsController.getUserMissingProfile
);
router.get(
  "/getUserDocuments",
  authenticated,
  userDetailsController.getStaticDocumentsData
);
router.get(
  "/getUserPostions",
  authenticated,
  userDetailsController.getStaticPositions
);
router.put("/", authenticated, userDetailsController.updateUserDetail);
router.put(
  "/updatePhoneOnAuthorise",
  // authenticated,
  userDetailsController.updatePhoneOnAuthorize
);
router.put(
  "/leaveTeam",
  authenticated,
  leaveTeamValidation,
  userDetailsController.leaveTeam
);
router.put(
  "/updateDocument",
  authenticated,
  uploadDocumentValidation,
  userDetailsController.updateDocument
);
router.delete(
  "/deleteDocument",
  authenticated,
  deleteDocumentValidation,
  userDetailsController.deleteDocument
);

router.post(
  "/pairPlayerWithGuardian",
  authenticated,
  userDetailsController.pairPlayerWithGuardian
);

router.get(
  "/getPlayerDocuments",
  authenticated,
  userDetailsController.getPlayerDocuments
);

module.exports = router;
