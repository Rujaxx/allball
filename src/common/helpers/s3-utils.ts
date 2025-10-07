import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";

const {
    S3_ACCESS_KEY,
    S3_BUCKET_REGION,
    S3_BUCKET,
    S3_SECRET_ACCESS_KEY,
} = require("../../v7/config/s3.config");
const logger = require("../../../app-config/utills/winston.util");

const config = {
    region: S3_BUCKET_REGION,
    credentials: {
        accessKeyId: S3_ACCESS_KEY,
        secretAccessKey: S3_SECRET_ACCESS_KEY,
    },
};

const client = new S3Client(config);

const deleteObject = async (Key: string) => {
    try {
        const deleteObjectCommand = new DeleteObjectCommand({
            Bucket: S3_BUCKET,
            Key,
        });

        const response = await client.send(deleteObjectCommand);
        logger.info("File Deleted", response)
        return true
    } catch (error) {
        logger.error("Failed to delete file:", error)
    }
}

module.exports = {
    deleteObject
}