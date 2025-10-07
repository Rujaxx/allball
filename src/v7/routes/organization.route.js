const express = require("express");
const router = express.Router();
const organizationController = require("../modules/organization/organization.controller");
const {
  authenticated,
} = require("../middlewares/authenticated.middleware");
const { roles } = require("../config/constants");

router.post(
  "/addorganization",
  authenticated,
  organizationController.createOrganization
);
router.get(
  "/getorganization/:id",
  authenticated,
  organizationController.getOrganization
);
router.post(
  "/queryOrganizations",
  authenticated,
  organizationController.queryOrganizations
);
router.post(
  "/searchOrganizations",
  authenticated,
  organizationController.searchOrganizations
);
router.put(
  "/updateorganization/:id",
  authenticated,
  organizationController.updateOrganization
);
router.delete(
  "/deleteorganization:id",
  authenticated,
  organizationController.deleteOrganization
);

router.get(
  "/getuserorganizations",
  authenticated,
  organizationController.getUserOrganizations
);

router.get(
  "/getProfileRegisteredOrganizations",
  authenticated,
  organizationController.getProfileRegisteredOrganizations
);

router.post(
  "/removeRegisteredOrganizationsFromProfile",
  authenticated,
  organizationController.removeRegisteredOrganizationsFromProfile
);

module.exports = router;
