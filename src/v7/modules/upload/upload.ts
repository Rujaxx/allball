const { sendResponse } = require("../../helpers/requestHandler.helper");
const GameModel = require("../schedulegames/schedulegames.model").default;
const AWS = require("aws-sdk");
const _ = require("lodash");
const {
  S3_ACCESS_KEY,
  S3_BUCKET_REGION,
  S3_BUCKET,
  S3_SECRET_ACCESS_KEY,
} = require("../../config/s3.config");
const logger = require("../../../../app-config/utills/winston.util");
const {
  replaceSpecialChar,
} = require("../../../common/helpers/string-utils.js");
AWS.config.update({
  accessKeyId: S3_ACCESS_KEY,
  secretAccessKey: S3_SECRET_ACCESS_KEY,
  region: S3_BUCKET_REGION,
});

const S3 = require("aws-sdk/clients/s3");

const s3 = new S3({
  accessKeyId: S3_ACCESS_KEY, // your AWS access id
  secretAccessKey: S3_SECRET_ACCESS_KEY, // your AWS access key
});

// Import express types
import { Request, Response, NextFunction } from "express";

// Define extended Request type to handle properties added by middleware
interface FileRequest extends Request {
  user: any,
  validated?: any,
  files?: any
};

const uploadParams = (Key: string, file: {data: any, mimetype: any}) => {
  return {
    Bucket: `${S3_BUCKET}`,
    Key,
    Region: S3_BUCKET_REGION,
    Body: file.data,
    ContentType: file.mimetype,
  };
};

/**
 * Handles file upload.
 * @param {Object} req - Express request object.
 * @param {Object} res - Express response object.
 * @param {Function} next - Express next function.
 * @returns {Promise<void>} A Promise representing the asynchronous operation.
 */
const upload = async (req: FileRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.files) {
      return sendResponse(res, false, 400, "File not selected.");
    }

    const file = req.files.file;
    const type = req.body.type;
    let data = [];
    if (Array.isArray(file)) {
      for (let i of file) {
        const img = await save(i, type);
        data.push(img);
      }
    } else {
      const img = await save(file, type);

      // Check if response should be an array or a single object
      if (req.url.includes("multi")) {
        data.push(img);
      } else {
        data = img;
      }
    }

    return sendResponse(res, true, 200, "Uploaded successfully.", {
      data,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Handles uploading multiple videos and saves them.
 * @param {Object} req - Express request object.
 * @param {Object} res - Express response object.
 * @param {Function} next - Express next function.
 * @returns {Promise<void>} A Promise representing the asynchronous operation.
 */
const uploadMultiVideo = async (req: FileRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.files) {
      return sendResponse(res, false, 400, "File not selected.");
    }

    const gameId = req.query.gameId;

    if (!gameId || typeof gameId !== "string") {
      return sendResponse(res, false, 400, "Query parameter 'gameId' is either missing or incorrectly formatted.");
    }

    const gameData = await GameModel.findById(gameId).lean();
    if (!gameData) {
      return sendResponse(res, false, 400, "Game not found.");
    }
    const file = req.files.file;

    if (req.url.includes("single")) {
      const video = await saveVideo(file, gameData.pairname, gameId);
      return sendResponse(res, true, 200, "Uploaded successfully.", {
        data: video,
      });
    }
    let data = [];
    if (Array.isArray(file)) {
      for (let i of file) {
        const video = await saveVideo(i, gameData.pairname, gameId);
        data.push(video);
      }
    } else {
      const video = await saveVideo(file, gameData.pairname, gameId);
      data.push(video);
    }

    return sendResponse(res, true, 200, "Uploaded successfully.", {
      data,
    });
  } catch (error) {
    logger.error(error);
    next(error);
  }
};

/**
 * Saves a video file to Amazon S3.
 * @param {Object} file - File object to be saved.
 * @param {string} gameName - Name of the game associated with the video.
 * @param {string} gameId - ID of the game associated with the video.
 * @returns {Promise<string>} A Promise representing the uploaded video key.
 */
async function saveVideo(file: any, gameName: string, gameId: string) {
  try {
    const Key = `${replaceSpecialChar(
      gameName
    )}-${gameId}/${Date.now()}-${replaceSpecialChar(file.name)}`;
    const uploaded = await s3.upload(uploadParams(Key, file)).promise();
    return uploaded.Key;
  } catch (e) {
    logger.error(e);
    return e;
  }
}

/**
 * Saves a file to Amazon S3 based on the provided type.
 * @param {Object} file - File object to be saved.
 * @param {string} type - Type of the file.
 * @returns {Promise<string>} A Promise representing the uploaded file key.
 */
const save = async (file: any, type: string) => {
  try {
    const Key = `${replaceSpecialChar(type)}/${Date.now()}-${replaceSpecialChar(
      file.name
    )}`;
    const uploaded = await s3
      .upload({ ...uploadParams(Key, file), ContentDisposition: "inline" })
      .promise();
    return uploaded.Key;
  } catch (e) {
    return e;
  }
};

const uploadAndGetSignedUrls = async (req: FileRequest, res: Response) => {
  try {
    if (
      !req.query.name ||
      typeof req.query.name !== "string"
    ) {
      return sendResponse(res, false, 400, "Query paramenter 'name' is either missing or not correctly formatted.");
    }

    if (
      !req.query.parts ||
      (typeof req.query.parts !== "string" &&
      typeof req.query.parts !== "number")
    ) {
      return sendResponse(res, false, 400, "Query paramenter 'parts' is either missing or not correctly formatted.");
    }

    const initializeUpload = await initializeMultipartUpload(req.query.name);
    const uploadProcess = await getMultipartPreSignedUrls(
      req.query.parts,
      initializeUpload.fileId,
      initializeUpload.fileKey
    );
    const result = {
      initializeUpload: initializeUpload,
      getSignedUrls: uploadProcess,
    };
    return sendResponse(res, true, 200, "Signed Urls fetched successfully.", {
      result,
    });
  } catch (error) {
    logger.error(error);
    return res.json({ message: "Internal server error" });
  }
};

const finalUploadUrl = async (req: FileRequest, res: Response) => {
  try {
    const uploadedUrl = await finalizeMultipartUpload(
      req.body.parts,
      req.body.fileId,
      req.body.fileKey
    );
    return sendResponse(res, true, 200, "Video url fetched successfully.", {
      uploadedUrl,
    });
  } catch (error) {
    logger.error(error);
    return res.json({ message: "Internal server error", error: error });
  }
};

async function initializeMultipartUpload(name: string) {
  const key = `${name}/${Date.now()}`;
  const multipartParams = {
    Bucket: S3_BUCKET,
    Key: key,
    ContentType: "video/mp4",
  };
  const multipartUpload = await s3
    .createMultipartUpload(multipartParams)
    .promise();
  return { fileId: multipartUpload.UploadId, fileKey: multipartUpload.Key };
}

async function getMultipartPreSignedUrls(parts: number | string, fileId: string, fileKey: string) {
  const multipartParams = {
    Bucket: S3_BUCKET,
    Key: fileKey,
    UploadId: fileId,
    Expires: 604800,
  };

  if (typeof parts === "string") {
    parts = parseInt(parts);
  }

  const promises = [];
  for (let index = 0; index < parts; index++) {
    promises.push(
      s3.getSignedUrlPromise("uploadPart", {
        ...multipartParams,
        PartNumber: index + 1,
      })
    );
  }
  const signedUrls = await Promise.all(promises);
  const partSignedUrlList = signedUrls.map((signedUrl, index) => {
    return {
      signedUrl,
      PartNumber: index + 1,
    };
  });
  return { parts: partSignedUrlList };
}

async function finalizeMultipartUpload(parts: any[], fileId: string, fileKey: string) {
  const multipartParams = {
    Bucket: S3_BUCKET,
    Key: fileKey,
    UploadId: fileId,
    MultipartUpload: {
      Parts: _.orderBy(parts, ["PartNumber"], ["asc"]),
    },
  };
  const completeMultipartUploadOutput = await s3
    .completeMultipartUpload(multipartParams)
    .promise();
  return completeMultipartUploadOutput;
}

const uploadBuffer = async (Bucket: string, Key: string, FileBuffer: any) => {
  try {
    const params = {
      Bucket,
      Key,
      Body: FileBuffer,
    };
    return await s3.upload(params).promise();
  } catch (error) {
    logger.error(error);
  }
};

module.exports = {
  upload,
  uploadMultiVideo,
  save,
  uploadAndGetSignedUrls,
  finalUploadUrl,
  uploadBuffer
}