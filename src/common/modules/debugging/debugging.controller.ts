import logger from "../../../v7/utils/winston.util";

import { sendResponse } from "../../../v7/helpers/requestHandler.helper";
import { slackPostAlert } from "../slack/slack_webhooks";

import {
  getEndpointFromRequest,
  getFilteredUserFromRequest,
} from "./debugging-alerts";
import { Request, Response, NextFunction } from "express"
import { ValidatedRequest } from "../../../v7/routes";

export const postLogMessage = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
  try {
    const { level, msg, data, uiVersion } = req.validated;
    const logLevel = level === "debug" ? "info" : level;

    const endpoint = getEndpointFromRequest(req);
    const filteredUser = getFilteredUserFromRequest(req);
    const meta: any = {
      endpoint,
      user: filteredUser,
    };
    if (data) {
      meta["data"] = data;
    }
    try {
      logger.log(logLevel, `[Debugging] ${msg}`, meta);
    } catch (e) {
      console.log(e)
      console.log("error from debug:", msg)
    }

    switch (level) {
      case "warn":
      case "error":
        slackPostAlert(endpoint, filteredUser, uiVersion, level, msg, data);
        break;
      default:
        break;
    }
    return sendResponse(res, true, 200, "OK");
  } catch (error) {
    next(error);
  }
};
