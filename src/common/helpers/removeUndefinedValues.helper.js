const removeUndefinedValues = (object) => {
  const newObject = { ...object };
  for (const [key, value] of Object.entries(newObject)) {
    if (value === undefined) {
      delete newObject[key];
    }
  }

  return newObject;
};

const removeUndefinedOrBlankValues = (object) => {
  const newObject = { ...object };
  for (const [key, value] of Object.entries(newObject)) {
    if (value === undefined || value === "") {
      delete newObject[key];
    }
  }

  return newObject;
};

module.exports = {
  removeUndefinedValues,
  removeUndefinedOrBlankValues,
};
