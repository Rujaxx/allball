import { Request, Response, NextFunction } from "express"
import { init } from "mixpanel";
import ApiLogModel, { ApiLog } from "../modules/apiLogs/apiLog.model";
import ApiLogSummaryModel, { ApiLogSummary } from "../modules/apiLogs/apiLogSummary.model";
const mixpanel = init(process.env.MIXPANEL_TOKEN as string)

export interface ValidatedRequest extends Request {
  validated?: any,
  user?: any
}

export interface ProcessedResponse extends Response {
  errorData?: any
}

/**
 * @method createApiLog
 * @param {Request} req express request object
 * @param {Response} res express response object
 * @param {NextFunction} next express next function
 * @description     Middleware to log information about an API request and the server response into the DB in apilogs
 * @returns null
 */
export const createApiLog = (req: ValidatedRequest, res: ProcessedResponse, next: NextFunction) => {
  // Skip logging for routine maintanance calls and other ignored routes
  const routesToIgnore = [
    "/"   // Typically used by Elastic Beanstalk to check the health of the server
  ];
  if (routesToIgnore.includes(req.originalUrl)) {
    return next();
  }

  // Update res.json to save the response body before sending it to the client
  // This means that we can access responseBody later
  let responseBody: any = undefined;
  const copyJSON = res.json;
  res.json = (jsonBody: any) => {
    res.json = copyJSON;
    responseBody = jsonBody;
    return res.json(jsonBody);
  };

  // Track the start of the call so that we can compare it at the end to find duration
  const startTime = Date.now();

  // Add hook for after response has been submitted to the client
  res.on("finish", async () => {
    let loggerData: ApiLog = {
      method: req.method,
      url: req.originalUrl,
      route: (req.baseUrl || "")+ req.path,
      requesterId: req.user?.id || null,
      requesterName: req.user?.name || null,
      requesterPhone: req.user?.phone || null,
      requesterEmail: req.user?.email || null,
      requestHeaders: JSON.stringify(req.headers),
      requestBody: null,
      query: JSON.stringify(req.query),
      responseStatusCode: res.statusCode,
      responseBody: null,
      duration: Date.now() - startTime,
      error: null
    };

    if (req.body && Object.keys(req.body).length > 0) {
      const maxLength = 500;
      let returnString = JSON.stringify(req.body)
      if (returnString.length > maxLength) {
        returnString = returnString.slice(0, maxLength) + "...";
      }
      loggerData.requestBody = returnString;
    }

    if (responseBody) {
      const maxLength = 500;
      let returnString = JSON.stringify(responseBody)
      if (returnString.length > maxLength) {
        returnString = returnString.slice(0, maxLength) + "...";
      }
      loggerData.responseBody = returnString;
    }

    if (res.errorData) {
      loggerData.error = JSON.stringify(res.errorData, Object.getOwnPropertyNames(res.errorData));
    }
    if (process.env.NODE_ENV === "production") {
      mixpanel.track("API LOG", loggerData, () => {})
    }
    
    /*
    * Since we are tracking the API log with MixPanel above, we are going to stop building these objects for the moment.
    * Leaving this code in here in case we need to reimplemnt our own logging in the DB directly
    */
    // await ApiLogModel.create(loggerData);
  });

  next();
};

/**
 * @method createApiLogSummary
 * @param {Date} startDate Start of date range for finding API Logs to summarize
 * @param {Date} endDate End of date range for finding API Logs to summarize
 * @description     Summarizes information about API requests for a given date range and logs summary to DB in apilogsummaries
 * @returns null
 */
export const createApiLogSummary = async (startDate: Date, endDate: Date) => {
  // Query for all API Logs within the given date range
  const logs: ApiLog[] = await ApiLogModel.find({
    createdAt: {
      $gte: startDate,
      $lte: endDate
    }
  })
    .select("method route responseStatusCode duration")
    .lean();

  let summaryData: ApiLogSummary = {
    startDate: startDate,
    endDate: endDate,
    totalCount: 0,
    routes: []
  };

  // Loop through all API logs to group them into similar routes and collect route information about:
  //  - Which statuses were returned
  //  - How many times was each status returned
  //  - What was the average duration for each route
  //  - What was the max duration for each route
  let routeMap: Record<string, {
    route: string,
    count: number,
    statuses: Record<number,number>,
    countForAverage: number,
    totalDurationForAverage: number,
    averageDuration: number,
    maxDuration: number
  }> = {};
  logs.forEach((log: ApiLog) => {
    summaryData.totalCount++;

    let thisRoute = routeMap[log.route];

    if (!thisRoute) {
      routeMap[log.route] = {
        route: log.route,
        count: 0,
        statuses: {},
        countForAverage: 0,
        totalDurationForAverage: 0,
        averageDuration: 0,
        maxDuration: 0
      };
      thisRoute = routeMap[log.route];
    }

    thisRoute.count++;

    if (!thisRoute.statuses[log.responseStatusCode]) {
      thisRoute.statuses[log.responseStatusCode] = 0;
    }
    thisRoute.statuses[log.responseStatusCode]++;

    if (log.duration && log.duration > 0) {
      thisRoute.countForAverage++;
      thisRoute.totalDurationForAverage += log.duration;
    }

    if (log.duration > thisRoute.maxDuration) {
      thisRoute.maxDuration = log.duration;
    }
  });

  // Final cleanup of data prior to inserting into DB
  for (const [route, routeInfo] of Object.entries(routeMap)) {
    // Calculate average duration for each route
    if (routeInfo.countForAverage > 0) {
      routeInfo.averageDuration = Math.round(routeInfo.totalDurationForAverage / routeInfo.countForAverage);
    }

    // Prep data for DB
    summaryData.routes.push({
      route: routeInfo.route,
      count: routeInfo.count,
      averageDuration: routeInfo.averageDuration,
      maxDuration: routeInfo.maxDuration,
      statuses: Object.keys(routeInfo.statuses).map((status) => ({
        code: parseInt(status),
        count: routeInfo.statuses[parseInt(status)]
      }))
    });
  }

  await ApiLogSummaryModel.create(summaryData);
};

/**
 * @method deleteApiLogs
 * @param {Date} startDate Start of date range for finding API Logs to delete
 * @param {Date} endDate End of date range for finding API Logs to delete
 * @description     Deletes API requests for a given date range from DB in apilogs
 * @returns null
 */
export const deleteApiLogs = async (startDate: Date, endDate: Date) => {
  // Find and remove all API Logs within the given date range
  await ApiLogModel.deleteMany({
    createdAt: {
      $gte: startDate,
      $lte: endDate
    }
  });
};