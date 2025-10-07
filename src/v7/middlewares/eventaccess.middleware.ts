import UserModel from "../modules/userAuth/user.model";
import EventModel from "../modules/event/event.model";
import { NextFunction, Response } from "express";
import { ValidatedRequest } from "../routes";

// Grant access to specific roles
const authorize = (obj: { in: string | number; key: string | number; }) => {
  return async (req: ValidatedRequest, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === "local") {
      return next();
    }
    try {
      let result = await UserModel.findById(req.user.id)
        .select("organizationid")
        .lean();
      if (!result) {
        return res.status(404).json({
          status: false,
          statusCode: 404,
          statusMessage: "User not found.",
        });
      }
      let findKey = obj.in === "body" ? req.body : obj.in === "query" ? req.query : req.params;
      let eventid = findKey[obj.key];
      if (result?.organizationid) {
        let findEvent = await EventModel.findOne({
          _id: eventid,
          organizationid: result.organizationid,
        })
          .select("_id")
          .lean();
        if (!findEvent) {
          return res.status(403).json({
            status: false,
            statusCode: 403,
            statusMessage: "Access Denied",
          });
        }
      }
    } catch (error) {
      console.log("event access error", error);
      return res.status(400).json({
        status: false,
        statusCode: 400,
        statusMessage: "Incorrect event id passed",
      });
    }
    next();
  };
};

module.exports = {
  authorize,
};
