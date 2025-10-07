import { Request, Response } from 'express';

interface FanPoints {
  msg?: string;
  fanPoints?: number | string;
}

interface ResSchema {
  status: boolean;
    statusCode: number;
    statusMessage: string;
    totalRecords: number;
    fanPoints?: FanPoints;
    data?: any;
    errors?: any;
    totalGamesCount?: number;
};

export const sendResponse = (
  res: Response,
  status = false,
  statusCode = 200,
  statusMessage = "Ok",
  data: any = null,
  totalRecords = 0,
  fanPoints: FanPoints | null = null,
  totalGamesCount: number | null = null
) => {
  const resSchema = {
    status,
    statusCode,
    statusMessage,
    totalRecords,
  } as ResSchema;

  if (fanPoints != null) {
    resSchema.fanPoints = {
      msg: fanPoints.msg,
      fanPoints: typeof(fanPoints.fanPoints) === "string" ? parseInt(fanPoints.fanPoints) : fanPoints.fanPoints,
    };
  }
  if (data != null) {
    resSchema.data = data;
  }
  if (totalGamesCount != null) {
    resSchema.totalGamesCount = totalGamesCount;
  }

  if (statusCode != 200 && data != null) {
    delete resSchema.data;
    resSchema.errors = data;
  }

  return res.status(statusCode).json(resSchema);
};
