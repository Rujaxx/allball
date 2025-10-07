const { sendResponse } = require("../helpers/requestHandler.helper");
exports.uploadDocument = async (req, res, files, folder_path) => {
  const file = files;
  let uniqueName = [],
    URL,
    img,
    fileName,
    ext,
    splitName,
    name;
  if (file.length >= 2) {
    for (const element of file) {
      img = element;
      fileName = img.name.split(".");
      ext = fileName.pop();
      splitName = fileName.join("");
      name = (splitName + "-" + Date.now() + "." + ext).split(" ").join("_");
      uniqueName.push(name);
      URL = folder_path + name;

      img.mv(URL, (err) => {
        if (err)
          return sendResponse(res, false, 201, "Something Went Wrong", err);
      });
    }
    return uniqueName;
  } else {
    img = file;
    fileName = img.name.split(".");
    ext = fileName.pop();
    splitName = fileName.join("");
    name = (splitName + "-" + Date.now() + "." + ext).split(" ").join("_");
    uniqueName.push(name);
    URL = folder_path + name;

    img.mv(URL, (err) => {
      if (err)
        return sendResponse(res, false, 201, "Something Went Wrong", err);
    });
    return uniqueName;
  }
};
