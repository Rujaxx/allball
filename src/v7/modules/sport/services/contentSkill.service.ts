import { Response } from 'express';
import { sendResponse } from '../../../helpers/requestHandler.helper';
import logger from '../../../utils/winston.util';
import ContentSkillModel from '../models/contentSkill.model';
import ContentSkillsData from "../../../seeder/contentSkill.seeder";

export const seederSaveContentSkillData = async (res: Response): Promise<void> => {
  try {
    const dataCount = await ContentSkillModel.countDocuments();
    if (dataCount === 0) {
      await ContentSkillModel.create(ContentSkillsData);
    }
  } catch (error) {
    logger.error(error);
  }
};