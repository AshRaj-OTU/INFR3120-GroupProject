var validateBooking = require('./validateBooking');

// Check whether an existing booking overlaps
// with the requested booking
function overlapQuery(booking) {
  return {
    bookingType: booking.bookingType,
    resourceId: booking.resourceId,
    date: booking.date,

    startTime: {
      $lt: booking.endTime
    },

    endTime: {
      $gt: booking.startTime
    }
  };
}

// Shared booking queue to prevent simultaneous conflicts
function makeCreator(getModel) {

  var pending = Promise.resolve();

  function withBookingLock(callback) {

    var task = pending.then(callback);

    // Keep the queue running if an operation fails
    pending = task.catch(function() {});

    return task;
  }

  // Create a new booking
  function createBooking(input) {

    return withBookingLock(async function() {

      var booking = validateBooking(input);

      var Booking = getModel();

      // Check for conflicting bookings
      var existing = await Booking.findOne(
        overlapQuery(booking)
      );

      if (existing) {

        var error = new Error(
          'This resource is already booked during that time.'
        );

        error.status = 409;

        throw error;
      }

      // Save booking to MongoDB
      return await Booking.create(booking);
    });
  }

  // Allow update and delete routes to use the same queue
  createBooking.withBookingLock = withBookingLock;

  return createBooking;
}

// Check MongoDB connection
var createBooking = makeCreator(function() {

  var mongoose = require('mongoose');

  if (mongoose.connection.readyState !== 1) {

    var error = new Error(
      'Database is offline. Booking is unavailable in preview mode.'
    );

    error.status = 503;

    throw error;
  }

  return require('../models/booking');
});

module.exports = createBooking;
module.exports.overlapQuery = overlapQuery;
module.exports.makeCreator = makeCreator;