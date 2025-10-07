function sleepAsync(delayMsec) {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMsec);
  });
}

module.exports = {
  sleepAsync,
};
