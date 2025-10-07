import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import logger from "../../../app-config/utills/winston.util";

export async function mongoMemoryServerConnect() {
  // const mongoServer = await MongoMemoryServer.create();
  // const uri = mongoServer.getUri();

  // mongoose.set("strictQuery", false);

  // try {
  //   const conn = mongoose.connection;
  //   await conn.close();
  //   conn.on("error", (error) => {
  //     logger.error("mongoMemoryServer: DB error", { error });
  //   });

  //   const m = await mongoose.connect(uri);
  //   console.log("A4")
  //   return mongoServer;
  // } catch (error) {
  //   logger.error("mongoMemoryServer: failed to connect", { error });
  //   throw error;
  // }
}

export async function mongoMemoryServerDisconnect(mongoServer: MongoMemoryServer) {
  // try {
  //   await mongoose.connection.close();
  //   await mongoServer.stop();
  // } catch (error) {
  //   logger.error("mongoMemoryServerDisconnect: internal error", { error });
  // }
}
