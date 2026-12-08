var express = require('express');
var router = express.Router();

var Booking = require('../lib/readBookings');
var schedule = require('../lib/equipmentSchedule');
var roomSchedule = require('../lib/schedule');
var mongoose = require('mongoose');
var crypto = require('crypto');
var BookingModel = require('../models/booking');
var validateBooking = require('../lib/validateBooking');
var createBooking = require('../lib/createBooking');
var requireLogin = require('../middleware/requireLogin');

// Display all upcoming bookings
router.get('/', async function(req, res, next) {
  try {
    var bookings = await Booking.find({
      date: { $gte: schedule.todayString() }
    });

    bookings.sort(function(a, b) {
      if (a.date < b.date) return -1;
      else if (a.date > b.date) return 1;
      else if (a.start < b.start) return -1;
      else if (a.start > b.start) return 1;
      else return 0;
    });

    res.render('bookings/index', {
      title: 'All bookings',
      bookings: bookings
    });

  } catch (err) {
    next(err);
  }
});

// Booking confirmation page
router.get('/confirmation/:id', async function(req, res, next) {
  try {
    if (!/^[0-9a-fA-F]{24}$/.test(req.params.id)) {
      return next();
    }

    var results = await Booking.find({
      _id: req.params.id
    });

    var booking = results[0];

    if (!booking) return next();

    res.render('bookings/confirmation', {
      title: 'Booking confirmed',
      booking: booking,
      mailed: req.query.mailed === '1'
    });

  } catch (err) {
    next(err);
  }
});

// Generate an error with a status code
function fail(status, message) {
  var error = new Error(message);
  error.status = status;
  return error;
}

// Check authentication and database connection
function checkReady(req, res, next) {
  if (!req.user || !req.user._id || !req.session) {
    return next(fail(401, 'Login required.'));
  }

  if (
    !BookingModel.schema.path('userId') ||
    mongoose.connection.readyState !== 1
  ) {
    return next(fail(503, 'Personal bookings are unavailable.'));
  }

  next();
}

// Verify booking ownership
function ownerQuery(req) {
  if (!/^[0-9a-fA-F]{24}$/.test(req.params.id)) {
    throw fail(404, 'Booking not found.');
  }

  return {
    _id: req.params.id,
    userId: req.user._id
  };
}

// Generate security token for booking forms
function bookingToken(req) {
  if (!req.session.bookingToken) {
    req.session.bookingToken = crypto
      .randomBytes(32)
      .toString('hex');
  }

  return req.session.bookingToken;
}

// Verify security token
function verifyToken(req, res, next) {
  var token = req.body && req.body.bookingToken;

  if (
    typeof token !== 'string' ||
    !req.session.bookingToken ||
    token !== req.session.bookingToken
  ) {
    return next(
      fail(403, 'Invalid booking request. Reload the page and try again.')
    );
  }

  next();
}

// Convert time into minutes
function minutes(time) {
  var parts = time.split(':');

  return Number(parts[0]) * 60 + Number(parts[1]);
}

// Validate updated booking information
function validateEdit(booking, input) {
  var updated = validateBooking(
    Object.assign({}, booking.toObject(), {
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime
    })
  );

  var start = minutes(updated.startTime);
  var end = minutes(updated.endTime);
  var duration = end - start;

  // Check opening hours and prevent past bookings
  if (
    start < 540 ||
    end > 1260 ||
    roomSchedule.at(updated.date, start) <= new Date()
  ) {
    throw fail(
      400,
      'Choose a future time between 9 AM and 9 PM.'
    );
  }

  // Study room validation
  if (updated.bookingType === 'room') {
    if (
      !roomSchedule.isDateBookable(updated.date) ||
      start % 30 !== 0 ||
      ![30, 60, 90, 120].includes(duration)
    ) {
      throw fail(
        400,
        'Invalid room date, start time or duration.'
      );
    }

  // Equipment booking validation
  } else if (
    !schedule.isBookableDate(updated.date) ||
    !schedule.slotStarts().includes(start) ||
    ![60, 120, 180].includes(duration)
  ) {
    throw fail(
      400,
      'Invalid equipment date, start time or duration.'
    );
  }

  return updated;
}

// My Bookings
// GET /bookings/my
router.get(
  '/my',
  requireLogin,
  checkReady,
  async function(req, res, next) {
    try {
      var records = await BookingModel.find({
        userId: req.user._id
      }).sort({
        date: 1,
        startTime: 1
      });

      res.render('bookings/my-bookings', {
        title: 'My Bookings',
        bookings: records.map(Booking.display),
        bookingToken: bookingToken(req)
      });

    } catch (err) {
      next(err);
    }
  }
);

// Display edit booking page
// GET /bookings/:id/edit
router.get(
  '/:id/edit',
  requireLogin,
  checkReady,
  async function(req, res, next) {
    try {
      var booking = await BookingModel.findOne(
        ownerQuery(req)
      );

      if (!booking) {
        throw fail(404, 'Booking not found.');
      }

      res.render('bookings/edit', {
        title: 'Edit Booking',
        booking: Booking.display(booking),
        bookingToken: bookingToken(req)
      });

    } catch (err) {
      next(err);
    }
  }
);

// Update an existing booking
// POST /bookings/:id/edit
router.post(
  '/:id/edit',
  requireLogin,
  checkReady,
  verifyToken,
  async function(req, res, next) {
    try {
      await createBooking.withBookingLock(async function() {

        // Verify the booking belongs to the logged-in user
        var query = ownerQuery(req);

        var booking = await BookingModel.findOne(query);

        if (!booking) {
          throw fail(404, 'Booking not found.');
        }

        // Validate updated booking details
        var updated = validateEdit(
          booking,
          req.body || {}
        );

        // Check for overlapping bookings
        // Exclude the current booking from the check
        var conflict = await BookingModel.findOne(
          Object.assign(
            createBooking.overlapQuery(updated),
            {
              _id: { $ne: booking._id }
            }
          )
        );

        if (conflict) {
          throw fail(
            409,
            'This resource is already booked during that time.'
          );
        }

        // Update booking in MongoDB
        var result = await BookingModel.updateOne(
          query,
          {
            $set: {
              date: updated.date,
              startTime: updated.startTime,
              endTime: updated.endTime
            }
          },
          {
            runValidators: true
          }
        );

        if (!result.matchedCount) {
          throw fail(404, 'Booking not found.');
        }
      });

      res.redirect(303, '/bookings/my');

    } catch (err) {
      next(err);
    }
  }
);

// Delete or cancel a booking
// POST /bookings/:id/delete
router.post(
  '/:id/delete',
  requireLogin,
  checkReady,
  verifyToken,
  async function(req, res, next) {
    try {
      await createBooking.withBookingLock(async function() {

        // Only the booking owner can delete it
        var booking = await BookingModel.findOneAndDelete(
          ownerQuery(req)
        );

        if (!booking) {
          throw fail(404, 'Booking not found.');
        }
      });

      res.redirect(303, '/bookings/my');

    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;