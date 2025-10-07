#!/usr/bin/env node

/**
 * Module dependencies.
 */

import jwt from "jsonwebtoken";
import Debug from "debug";
const debug = Debug("node-skeleton:server");
import http  from "http";

import { Server } from "socket.io";
import {
  resetAutoStatTimer,
  saveMobileDataToProfile,
} from "./src/v7/helpers/scoreboard.helper";

require("dotenv").config();
require("./app-config/utills/db-connection.util.js");
import express, { ErrorRequestHandler } from "express";
const path = require("path");
import cookieParser from "cookie-parser";
import morgan from "morgan";
import logger, { LoggerStream } from "./src/v7/utils/winston.util.js";
import swaggerUi from "swagger-ui-express";
import cors from "cors";
const YAML = require("yamljs");
const fileupload = require("express-fileupload");
const { sendResponse } = require("./src/v7/helpers/requestHandler.helper");
const compression = require("compression");
const { stringRemoveMiddle } = require("./src/common/helpers/string-utils");
const gamesocket = require("./src/v7/sockets/gamesocket");
// import { ioconnection } from "./src/v7/sockets/gamesocket";
import { createApiLog, createApiLogSummary, deleteApiLogs, ProcessedResponse } from "./src/v7/middlewares/apilogger.middleware";
import { WORKER_THREADS_HANDLER } from "./src/v7/config/constants";
import { runWorker } from "./src/v7/utils/runworker";
// Route files
import indexRouterv7 from "./src/v7/routes/index";
const app = express();
app.disable("x-powered-by");
app.set("etag", false);

// compress all request
app.use(compression());
// view engine setup
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");
const regexString =
  "\\bhttps?://(?:[a-zA-Z0-9-]+\\.)?[a-zA-Z0-9-]+\\.ngrok-free\\.app\\b";
const regex = new RegExp(regexString);
const allowedOrigins = [
  process.env.FRONTEND_APP_URL as string,
  "http://localhost:3000" as string,
  "https://qa.d3innivq2qo7b5.amplifyapp.com" as string,
  "https://stream.allballapp.com" as string,
  "https://admin.allballapp.com" as string,
  "https://pre-prod2.d2o5t3zpbp8ac2.amplifyapp.com" as string,
  // Registration App endpoints
  "https://pre-production.d34ij2gmntvtyr.amplifyapp.com" as string,
  "https://registration.allballapp.com" as string,
  regex,
];

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
morgan.token("body", (req: any) => {
  return JSON.stringify(req.body);
});
morgan.token("headers", (req) => {
  const result = [];
  for (const k in req.headers) {
    const v = req.headers[k];
    if (k === "authorization") {
      result.push(`${k}: ${stringRemoveMiddle(v, 15)}`);
    } else if (
      ["offset", "timezone"].includes(k) ||
      k.startsWith("x-allball-")
    ) {
      result.push(`${k}: ${v}`);
    }
  }
  return result.join(" ");
});

morgan.token("params", (req: any) => {
  return JSON.stringify(req.params);
});
app.use(
  morgan(
    ":method :url headers :headers params :params body :body duration :response-time ms" as any,
    { stream: new LoggerStream() },
  )
);

app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ limit: "200mb", extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));
app.use(
  fileupload({
    createParentPath: true,
  })
);

// API Logging
app.use(createApiLog);

// Topmost URL
app.use("/api/v7", indexRouterv7);

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(YAML.load(`${__dirname}/src/v7/documentation/swagger.yaml`))
);

app.get("/health", (req, res) => {
  res
    .status(200)
    .json({ status: true, statusCode: 200, statusMessage: "Alive!!!" });
});

app.get("/", (req, res) => {
  let date = new Date();
  res.render("index", {
    title: "Baller App Api",
    timezone: date.toLocaleString(),
  });
});

app.get("/timezone", (req, res) => {
  res.render("timezone", {});
});

app.get("/signupallowed", (req, res) => {
  res.status(200).json({
    status: true,
    statusCode: 200,
    statusMessage: "Signup Allowed Check.",
    isAllowed: true,
    date: new Date(),
  });
});

//socket testings
app.get("/socket", (req, res) => {
  res.sendFile(__dirname + "/index.html");
});
app.get("/socket2", (req, res) => {
  res.sendFile(__dirname + "/index2.html");
});

// Cron Jobs
import("./src/v7/modules/cron/teamInviteCron.js");
import("./src/v7/modules/cron/teamEventNameCron.js");
import("./src/v7/modules/cron/updatePastGameSessionCron.js");
// import("./src/v7/modules/cron/handleDaylightCron.js");
import("./src/v7/modules/cron/handleOfflineData.js");
import("./src/v7/modules/cron/gameDayReminder.js");
import("./src/v7/modules/cron/practiceActivityReminder.js");
import("./src/v7/modules/cron/queuedNotificationCron.js");
import("./src/v7/modules/cron/updatePaidRegistrations.js");

/*
* Since we are logging API calls through MixPanel, we are disabling the auto summarizing and saving of the apilog
* and apilogsummary records.  This code will be retained in case we need to reenable API logging within our own DB
*/
//import("./src/v7/modules/cron/handleApiLogsCron.js");

const errorHandler: ErrorRequestHandler = (err, req, res: ProcessedResponse, next) => {
  console.log("ERROR HANDLER: ", err)
  if (err.name === "TokenExpiredError" || err.message === "invalid signature") {
    return sendResponse(
      res,
      false,
      401,
      'Your login session has expired. Please log out and log back in by selecting the profile picture in the upper right corner and then selecting "log out".'
    );
  }
  logger.error(
    `${err.status || 500} | ${err.message} | ${req.originalUrl} | ${
      req.method
    } | ${req.ip}`,
    { error: err }
  );

  // Populate a new property on the response object so we can log it later
  res.errorData = err;

  return sendResponse(
    res,
    false,
    err.status || 500,
    err.message || "Internal server error."
  );
};
app.use(errorHandler);

// Handle unhandled promise rejections
process.on("unhandledRejection", (err, _promise) => {
  console.log(err);
  //   // Close server & exit process
  //   // server.close(() => process.exit(1));
});


app.set("port", process.env.PORT || 7475);

const server =  new http.Server(app);

const io = new Server(server, {
  pingTimeout: 20000, // timeout after 10 seconds without a pong
  pingInterval: 10000,
  allowEIO3: true,
  cors: {
    origin: "*"
  },
  transports: ["websocket", "polling"],
});

io.use(function (socket: any, next: any) {
  if (
    socket.handshake.query &&
    socket.handshake.query.webTokenByPass == "true"
  ) {
    let obj = {
      id: socket.handshake.query.userId,
    };
    socket.decoded = obj;
    next();
  } else {
    if (socket.handshake.query && socket.handshake.query.token) {
      jwt.verify(
        socket.handshake.query.token,
        process.env.JWT_SECRET!,
        function (err: any, decoded: any) {
          if (err) {
            next(new Error("Authentication error"));
            return;
          }
          socket.decoded = decoded;
          socket.join(socket.decoded.id);
          next();
        }
      );
    } else {
      next(new Error("Authentication error"));
    }
  }
}).on("connection", (socket: any) => {
  console.log("version", socket.handshake.query.version);
  if (socket.handshake.query.version) {
    require(`./src/${socket.handshake.query.version}/sockets/socket`)(
      socket,
      io
    );
  } else {
    require("./src/v7/sockets/socket")(socket, io);
  }

  // This event listener is for web scheduler socket functionality
  socket.on("joinWebUser", function (data: any) {
    socket.join(data.eventid);
  });

  // Initialize the gamesocket module's socket.io connection so that its functions work correctly
  gamesocket.ioconnection(socket, io);
  // ends here

  socket.on("pingserver", (data: any) => {
    console.log("server handshake", data);
  });

  socket.on("pong", async (data: any, callback: (data: any) => {}) => {
    callback(data);
    let userId;
    if (data.userId) userId = data.userId;
    else userId = socket.decoded.id;

    await saveMobileDataToProfile(userId, data);
  });

  socket.on("disconnect", function () {
    console.log("A user disconnected");
  });

  socket.on("error", function (err: any) {
    console.log(err, "socket error");
  });
});

/**
 * Listen on provided port, on all network interfaces.
 */

server.listen(process.env.PORT || 7475, () => {
  console.log("Server is Listening", process.env.PORT|| 7475);
});

server.on("error", onError);

server.on("listening", onListening);

/**
 * Event listener for HTTP server "error" event.
 */

// eslint-disable-next-line no-inner-declarations
function onError(error: { syscall: string; code: any; }) {
  if (error.syscall !== "listen") {
    console.log(error, "server error");
    throw error;
  }

  // handle specific listen errors with friendly messages
  switch (error.code) {
    case "EACCES":
      console.error((process.env.PORT || 7475) + " requires elevated privileges");
      process.exit(1);
      break;
    case "EADDRINUSE":
      console.error((process.env.PORT || 7475) + " is already in use");
      process.exit(1);
      break;
    default:
      throw error;
  }
}


/**
 * Event listener for HTTP server "listening" event.
 */

// eslint-disable-next-line no-inner-declarations
function onListening() {
  const addr = server.address();
  const bind = typeof addr === "string" ? "pipe " + addr : "port " + addr?.port;
  debug("Listening on " + bind);
  // initServer();
  resetAutoStatTimer();
  if (process.env.NODE_ENV == "production") {
    runWorker(WORKER_THREADS_HANDLER.offline); //Added to auto start offline data creation, on PR merge
  }
}

export default app //used for testing