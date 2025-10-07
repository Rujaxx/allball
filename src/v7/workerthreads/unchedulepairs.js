const { workerData, parentPort } = require("worker_threads");

let draftIds = workerData.draftIds;
let publishedIds = workerData.publishedIds;
let status = workerData.status;

async function execute(draftIds, publishedIds, status) {
  return new Promise((resolve) => {
    if (status == 2) {
      let scheduleIds = JSON.parse(draftIds).map(function (obj) {
        return obj._id.toString();
      });
      draftIds = JSON.parse(draftIds).map(function (obj) {
        return obj.staffRequirementdetail.toString();
      });
      draftIds = [...new Set(draftIds)];

      publishedIds = JSON.parse(publishedIds).map(function (obj) {
        return obj.staffRequirementdetail.toString();
      });
      publishedIds = [...new Set(publishedIds)];
      draftIds = draftIds.filter(function (obj) {
        return publishedIds.indexOf(obj) == -1;
      });
      resolve({ draftIds, scheduleIds });
    }
    if (status == 1) {
      let scheduleIds = JSON.parse(draftIds).map(function (obj) {
        return obj._id.toString();
      });

      draftIds = JSON.parse(draftIds).map(function (obj) {
        return obj.staffRequirementdetail.toString();
      });
      draftIds = [...new Set(draftIds)];
      resolve({ draftIds, scheduleIds });
    }
  });
}

execute(draftIds, publishedIds, status).then((result) =>
  parentPort.postMessage(result)
);
