import logger from "../../../utils/winston.util";
import { sendResponse } from "../../../helpers/requestHandler.helper";

export const seederSaveFolderData = async () => {
  try {

  } catch (error) {
    logger.error(error);
    return sendResponse(res, true, 500, "Internal Server Error", error);
  }
}