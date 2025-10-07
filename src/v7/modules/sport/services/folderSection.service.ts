import { Response } from 'express';
import FolderSectionModel from '../models/folderSection.model';
import logger from '../../../utils/winston.util';
import FolderSectionData from "../../../seeder/folderSection.seeder";

export const seederSaveFolderSectionData = async (res: Response): Promise<void> => {
  try {
    const dataCount = await FolderSectionModel.countDocuments();
    if (dataCount === 0) {
      await FolderSectionModel.create(FolderSectionData);
    }
  } catch (error) {
    logger.error(error);
  }
};