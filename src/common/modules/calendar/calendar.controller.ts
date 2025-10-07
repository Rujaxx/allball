import fetch from "node-fetch";
import { sendResponse } from "../../../v7/helpers/requestHandler.helper";
import { Request, Response } from "express"
import { ValidatedRequest } from "../../../v7/routes";


export const getCalendarForUser = async (req: ValidatedRequest, res: Response) => {
  const userProfileId = req.query.userId;
  const googleRefreshToken = req.query.googleRefreshToken || "";
  const deviceType = req.query.deviceType || "ios";
  try {
    const path = await fetch(
      `${process.env.CALENDAR_SYNC_URL}getPath/${userProfileId}?googleRefreshToken=${googleRefreshToken}&deviceType=${deviceType}`
    );
    const data = await path.json();
    return sendResponse(res, true, 200, "Retrieved user calendar", {
      path: data.filePath,
    });
  } catch (error) {
    console.log(error);
    return sendResponse(res, true, 400, "Failed to retrieve with error", {
      error: error,
    });
  }
};

export const unsubscribeFromGoogleCalendar = async (req: ValidatedRequest, res: Response) => {
  const userProfileId = req.user.id;
  try {
    const deviceType = req.query.deviceType || "ios";
    const response = await fetch(
      `${process.env.CALENDAR_SYNC_URL}unsubscribe/${userProfileId}?deviceType=${deviceType}`
    );
    const data = await response.json();
    return sendResponse(res, true, 200, "Retrieved user calendar", {
      success: true,
    });
  } catch (error) {
    console.log(error);
    return sendResponse(res, true, 400, "Failed to unsubscribe", {
      error: error,
    });
  }
}