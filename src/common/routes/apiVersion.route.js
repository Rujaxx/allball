const express = require("express");
const router = express.Router();

const {
  authenticated,
} = require("../../v7/middlewares/authenticated.middleware");

const apiVersionController = require("../modules/apiVersion/apiVersion.controller");

router.get("/", authenticated, apiVersionController.updateApiVersion);

module.exports = router;
