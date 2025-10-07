var timers = new Object();

module.exports = {
  startTimer,
  stopTimer,
};

/**
 * @param {*} userId
 * @param {*} calenderEventId
 * @param {*} timerId
 * @param {*} time
 * @param {*} callback
 * @param  {...any} callbackArgs
 */
// function startTimer(data, callback, callbackArgs) {
//   console.log("startTimer")
//   let { time, timerId } = data;
//   let timerObj = setInterval(callback, time, callbackArgs);
//   if (!timers[timerId]) {
//     timers[timerId] = timerId;
//   }
//   timers[timerId] = {
//     time,
//     timerObj,
//   };
// }

async function startTimer(data, callback, callbackArgs) {
  // if (!data.timeState) {
  //   await addTimer(data, callbackArgs);
  // }
  let { time, timerId, timerType } = data;
  let timerObj;
  if (timerType) {
    timerObj = setTimeout(callback, time * 60 * 1000, callbackArgs);
  } else {
    timerObj = setInterval(callback, time * 60 * 1000, callbackArgs);
  }
  if (!timers[timerId]) {
    timers[timerId] = timerId;
  }
  timers[timerId] = {
    time,
    timerObj,
  };
}

/**
 * @function stopTimer
 * @param {*} timerId
 * @description This funtion is used to stop game stat tracking timer
 */
async function stopTimer(timerId, timerType) {
  // check timers onject have property userId and timerId
  // eslint-disable-next-line no-prototype-builtins
  if (timers.hasOwnProperty(timerId)) {
    if (timerType) {
      clearTimeout(timers[timerId].timerObj);
    } else {
      clearInterval(timers[timerId].timerObj);
    }
    delete timers[timerId];
  }
  // await deleteTimer(timerId);
}
