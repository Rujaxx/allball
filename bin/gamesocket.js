let IO = "";
let Socket = "";
exports.ioconnection = (socket, io) => {
  IO = io;
  Socket = socket;
};

exports.GameEmitter = (data, type, userId, event) => {
  if (type == "scheduledgame") {
    IO.to(event).emit("scheduledgame", { data: data });
  } else if (type == "importGamesError") {
    IO.to(event).emit("importGamesError", { data: data });
  } else if (type == "stopImportAutoFill") {
    IO.to(event).emit("stopImportAutoFill", { data: null });
  } else {
    console.log("stop autofill");
    IO.to(event).emit("stopautofill", { data: null });
  }
};

exports.staffEmitter = (data, type, userId, event) => {
  if (type == "staffAutofill") {
    IO.to(event).emit("staffAutofill", { data: data });
  } else {
    console.log("stop staff autofill", event);
    IO.to(event).emit("stopStaffautofill", { data: null });
  }
};
