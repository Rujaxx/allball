import { createLogger, format, transports } from "winston";
require("winston-daily-rotate-file");
import {
  DIR_NAME,
  ZIP_ARCHIVE,
  MAX_SIZE,
  MAX_FILES,
  LOG_FILE_NAME,
  DATE_PATTERN,
} from "../config/winston.config" ;
const { combine, timestamp, prettyPrint } = format;

const dailyTransport = new transports.DailyRotateFile({
  filename: LOG_FILE_NAME,
  dirname: DIR_NAME,
  datePattern: DATE_PATTERN,
  zippedArchive: ZIP_ARCHIVE || ZIP_ARCHIVE === "true" ? true : false,
  maxSize: MAX_SIZE,
  maxFiles: MAX_FILES,
});

const logger = createLogger({
  format: combine(timestamp(), prettyPrint()),
  transports: [dailyTransport],
  exitOnError: false, // do not exit on handled exceptions
});

if (process.env.APP_ENV !== "production") {
  logger.add(
    new transports.Console({
      level: "debug",
      handleExceptions: true,
    })
  );
}

// create a stream object with a 'write' function that will be used by `morgan`
// logger.stream = (options?: any) => new stream.Duplex({
//   write: function (message: any, _encoding: any) {
//     // use the 'info' log level so the output will be picked up by both transports (file and console)
//     logger.info(message);
//   },
// });


export class LoggerStream {
  write(message: string) {
      logger.info(message.substring(0, message.lastIndexOf('\n')));
  }
}

export default logger
