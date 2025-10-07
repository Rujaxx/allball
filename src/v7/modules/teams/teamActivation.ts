import mongoose from "mongoose"
import { Response, NextFunction } from "express"
import { ValidatedRequest } from "../../routes"
import TeamModel from "./team.model"
import { sendResponse } from "../../helpers/requestHandler.helper"
import logger from "../../utils/winston.util"

export const deactivateTeam = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = new mongoose.Types.ObjectId(req.params.id)
      const now = new Date()
      const update = await TeamModel.findByIdAndUpdate(
        id,
        {
          $set: {
            updatedBy: req.user.id,
            deactivatedAt: now
          },
          $push:{
            activationDeactivationHistory:{
              activityDate: now,
              status: "Deactivated",
              profileId: req.user.id
            }
          }
        },
        {new: true}
      )
      return sendResponse(res, true, 200, "Team has been deactivated successfully.", update)
    } catch (error: any) {
      logger.error(`Deactivate team error: ${error}`)
      return sendResponse(res, false, 500, "Could not deactivate team", {})
    }
  }

  export const reactivateTeam = async (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = new mongoose.Types.ObjectId(req.params.id)
      const update = await TeamModel.findByIdAndUpdate(
        id,
        {
          $set: {
            updatedBy: req.user.id,
          },
          $unset: {
            deactivatedAt: 1
          },
          $push:{
            activationDeactivationHistory:{
              activityDate: new Date(),
              status: "Activated",
              profileId: req.user.id
            }
          }
        },
        { new: true }
      )
      return sendResponse(res, true, 200, "Team has been reactivated successfully.", update)
    } catch (error: any) {
      logger.error(`Deactivate team error: ${error}`)
      return sendResponse(res, false, 500, "Could not activate team", {})
    }
  }
