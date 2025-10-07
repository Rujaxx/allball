const moment = require('moment')
function getCurrentDateOfTimezone(timeZone = "America/Denver") {
    try {
        // Date object initialized as per New Zealand timezone. Returns a datetime string
        let nz_date_string = new Date().toLocaleString("en-US", { timeZone: timeZone });

        // Date object initialized from the above datetime string
        return moment(new Date(nz_date_string)).format("YYYY-MM-DD");

    } catch (error) {
        console.log(error)
        return new Date()
    }
}

module.exports = { getCurrentDateOfTimezone }