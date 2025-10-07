import express, { Router } from "express";
const router = Router();
import { authenticated } from"../middlewares/authenticated.middleware";

import {
  bucket1Controller,
  // bucket2Controller,
  bucket3Controller,
  getOfflineData,
} from "../modules/offline/offline.controller";

router.get("/getOfflineData/bucket1", authenticated, bucket1Controller);

// router.get("/getOfflineData/bucket2", authenticated, bucket2Controller);

router.get("/getOfflineData/bucket3", authenticated, bucket3Controller);

router.get("/getOfflineData", authenticated, getOfflineData);

module.exports = router;
