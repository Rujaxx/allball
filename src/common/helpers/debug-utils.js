const logger = require("../../v7/utils/winston.util").default;

/**
 * Logs the result of `model.aggregate(pipeline.slice(0, stageCount))` for
 * every stageCount from 1 to the length of the pipeline.
 *
 * This is done as an async task.
 *
 * @param countsOnly Only log the object counts, not their contents.
 */
function debugLogPipelineEveryStage(
  label,
  model,
  pipeline,
  countsOnly = false
) {
  (async () => {
    await debugLogPipelineEveryStagePromise(label, model, pipeline, countsOnly)
  })();
}

/**
 * Same as `debugLogPipelineEveryStage` except it is a promise that waits
 * for all the logging to be done.
 *
 * Only use this if you're sure you need to wait for the logging (a full
 * pipeline can take a decent amount of time to log). One good use-case is
 * in tests using `mongodb-memory-server`, so you can wait for all the logging
 * before tearing down.
 */
async function debugLogPipelineEveryStagePromise(
  label,
  model,
  pipeline,
  countsOnly = false
) {
  for (let i = 1; i <= pipeline.length; i++) {
    await debugLogPartialPipelineAsync(
      `${label}: stages 1-${i}`,
      model,
      pipeline,
      i,
      countsOnly
    );
  }
}

/**
 * Logs the result of `model.aggregate(pipeline.slice(0, stageCount))`.
 *
 * This is done as an async task, so if that's a problem for your debugging
 * then use `debugLogPartialPipelineAsync`.
 */
function debugLogPartialPipeline(label, model, pipeline, stageCount) {
  (async () => {
    await debugLogPartialPipelineAsync(label, model, pipeline, stageCount);
  })();
}

/**
 * Same as debugLogPartialPipeline but exposes the promise.
 */
async function debugLogPartialPipelineAsync(
  label,
  model,
  pipeline,
  stageCount,
  countsOnly = false
) {
  try {
    const result = await model.aggregate(pipeline.slice(0, stageCount));
    if (result.length === 0) {
      logger.info(`${label}: no results`);
    } else if (countsOnly) {
      logger.info(`${label}: ${result.length} results`);
    } else {
      for (const [i, x] of result.entries()) {
        logger.info(`${label} obj ${i}: ${JSON.stringify(x)}`);
      }
    }
  } catch (error) {
    logger.info(`${label}: execution failed`, {
      error,
      stage: pipeline[stageCount - 1],
    });
    throw error;
  }
}

module.exports = {
  debugLogPipelineEveryStage,
  debugLogPipelineEveryStagePromise,
  debugLogPartialPipeline,
  debugLogPartialPipelineAsync,
};
