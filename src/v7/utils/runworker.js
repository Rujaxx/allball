/* eslint-disable no-console */
const { Worker } = require("worker_threads");
const offlineModel = require("../modules/offline/offline.model").default;
const EventModel = require("../modules/event/event.model").default;

exports.runWorker = async (path, workerData) => {
  return new Promise((resolve, reject) => {
    //first argument is filename of the worker  ("./workerthreads/pairup.js"
    const worker = new Worker(path, {
      workerData,
    });
    worker.on("message", (data) => {
      if (data && data.callFrom == "offlineCron") {
        console.log("offlineCron", data);
        offlineModel.create(data);
      }
      resolve(data);
      if (data && data.callFrom == "bucketEvent2Controller") {
        console.log("bucketEvent2Controller", data);
        EventModel.updateOne(
          {
            _id: data.eventId,
          },
          {
            $set: { eventOfflineUrl: data.eventOfflineUrl },
          }
        ).exec();
      }
      resolve(data);
    }); //This promise is gonna resolve when messages comes back from the worker thread
    worker.on("error", reject);
    worker.on("exit", (code) => {
      if (code !== 0) {
        reject(new Error(`Worker stopped with exit code ${code}`));
      }
    });
  });
};
