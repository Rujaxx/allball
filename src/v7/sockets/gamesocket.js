let IO = "";
let Socket = "";
let sigleUser = "";
exports.ioconnection = (socket, io, userObj) => {
  IO = io;
  Socket = socket;
  sigleUser = userObj;
};

exports.GameEmitter=(data,type,userId,event)=>{
  if(type == "scheduledgame"){
      IO.to(event).emit("scheduledgame", {"data":data});
  }else if(type == "importGamesError"){
      IO.to(event).emit("importGamesError", {"data":data});
  }else if(type == "stopImportAutoFill"){
      IO.to(event).emit("stopImportAutoFill", {"data":null});
  }else{
      console.log("stop autofill")
      IO.to(event).emit("stopautofill", {"data":null});
  }
}  

exports.staffEmitter=(data,type,userId,event)=>{
  if(type == "staffAutofill"){
      IO.to(event).emit('staffAutofill', {"data":data});
  }else{
      console.log("stop staff autofill",event)
      IO.to(event).emit('stopStaffautofill', {"data":null});
  }
}

/*
*  These function versions were not used before and don't seem to work correctly
*  Keeping them for now in case these are necessary 
*/

// exports.GameEmitter = (data, type, userId, event) => {
//   if (type == "scheduledgame") {
//     console.log(
//       "scheduledgame" + " " + userId + "---" + sigleUser[userId + "-" + event]
//     );
//     IO.to(sigleUser[userId + "-" + event]).emit("scheduledgame", {
//       data: data,
//     });
//   } else if (type == "importGamesError") {
//     console.log(
//       "importGamesError" +
//         " " +
//         userId +
//         "---" +
//         sigleUser[userId + "-" + event]
//     );
//     IO.to(sigleUser[userId + "-" + event]).emit("importGamesError", {
//       data: data,
//     });
//   } else {
//     console.log(
//       "autofillstop" + " " + userId + "---" + sigleUser[userId + "-" + event]
//     );
//     IO.to(sigleUser[userId + "-" + event]).emit("stopautofill", { data: null });
//   }
// };



// exports.staffEmitter = (data, type, userId, event) => {
//   if (type == "staffAutofill") {
//     console.log("staffAutofillEmit-----------------", data);
//     console.log(
//       "staffAutofill" + " " + userId + "---" + sigleUser[userId + "-" + event]
//     );
//     IO.to(sigleUser[userId + "-" + event]).emit("staffAutofill", {
//       data: data,
//     });
//   } else {
//     console.log(
//       "StopstaffAutofillEmit" +
//         " " +
//         userId +
//         "-___--" +
//         sigleUser[userId + "-" + event]
//     );
//     console.log(
//       "StopstaffAutofillEmit" +
//         " " +
//         userId +
//         "---" +
//         sigleUser[userId + "-" + event]
//     );
//     IO.to(sigleUser[userId + "-" + event]).emit("stopStaffautofill", {
//       data: null,
//     });
//   }
// };
