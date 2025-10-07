const express = require("express");
const router = express.Router();
const partnerController = require("../modules/partners/partnerController");

const { authenticated } = require("../middlewares/authenticated.middleware");

router.post("/getOrgPartners", authenticated, partnerController.getOrgPartners);
router.post("/addPartner", authenticated, partnerController.addPartner);
router.post("/updatePartner", authenticated, partnerController.updatePartner);
router.post(
  "/getPartnerEvents",
  authenticated,
  partnerController.getPartnerEvents
);
router.post("/getOrgEvents", authenticated, partnerController.getOrgEvents);

module.exports = router;
