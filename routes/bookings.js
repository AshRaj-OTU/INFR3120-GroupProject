// The table of all upcoming bookings, and the confirmation page shown right
// after a booking is made.

var express = require('express');
var router = express.Router();

var mongoose = require('mongoose');
var Booking = require('../lib/readBookings');
var BookingModel = require('../models/booking');
var schedule = require('../lib/equipmentSchedule');
var roomSchedule = require('../lib/schedule');
var validateBooking = require('../lib/validateBooking');
var overlapQuery = require('../lib/createBooking').overlapQuery;
var requireLogin = require('../middleware/requirelogin');

/* GET /bookings : every upcoming booking, in a table. */
router.get('/', async function(req, res, next) {
  try {
    // Dates are "YYYY-MM-DD" strings, so $gte (greater than or equal) on the
    // text also means "today or later".
    var bookings = await Booking.find({ date: { $gte: schedule.todayString() } });

    // earliest date first, and earliest start time when two are on the same day
    bookings.sort(function(a, b) {
      if (a.date < b.date) return -1;
      else if (a.date > b.date) return 1;
      else if (a.start < b.start) return -1;
      else if (a.start > b.start) return 1;
      else return 0;
    });

    res.render('bookings/index', { title: 'All bookings', bookings: bookings });
  } catch (err) {
    next(err);
  }
});

/* GET /bookings/confirmation/:id : the "you're booked" page. */
router.get('/confirmation/:id', async function(req, res, next) {
  try {
    // A MongoDB _id is 24 hex characters. Anything else can never match a
    // booking, so go straight to the 404 page instead of querying.
    if (!/^[0-9a-fA-F]{24}$/.test(req.params.id)) return next();

    // find() always gives back an array, so take the first (and only) match.
    var results = await Booking.find({ _id: req.params.id });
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

// my bookings, edit and delete. every route below needs you logged in (requireLogin)

// sorts by date, and by start time when two are on the same day
function byDateThenStart(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.start - b.start;
}

function isObjectId(id) {
  return /^[0-9a-fA-F]{24}$/.test(id);
}

function dbOffline() {
  var error = new Error('Database is offline. Bookings cannot be changed in preview mode.');
  error.status = 503;
  return error;
}

// ts only finds the booking if it's yours. someone else's booking and a fake id
// both give back null, so you get the same 404 either way and can't tell which ids are real
async function findOwnBooking(req) {
  if (!isObjectId(req.params.id)) return null;
  if (mongoose.connection.readyState !== 1) throw dbOffline();
  return await BookingModel.findOne({ _id: req.params.id, userId: req.user._id });
}

function toMinutes(time) {
  var parts = String(time).split(':');
  return Number(parts[0]) * 60 + Number(parts[1]);
}

// same rules as the rooms and equipment routes so an edit can't sneak past them.
// open 9am to 9pm, rooms go in 30 min steps up to 2 hrs, equipment in 1 hr steps up to 3 hrs
function checkBookingRules(b) {
  var errors = [];
  var start = toMinutes(b.startTime);
  var end = toMinutes(b.endTime);
  var length = end - start;
  var isRoom = b.bookingType === 'room';
  var dateOk = isRoom ? roomSchedule.isDateBookable(b.date) : schedule.isBookableDate(b.date);

  if (!dateOk) errors.push('Pick a date between today and one week from now.');
  if (start < 540 || end > 1260) errors.push('Bookings must be between 9:00 AM and 9:00 PM.');
  if (isRoom && (start % 30 !== 0 || end % 30 !== 0 || length > 120))
    errors.push('Study rooms are booked in 30 minute steps, up to 2 hours.');
  if (!isRoom && (start % 60 !== 0 || end % 60 !== 0 || length > 180))
    errors.push('Equipment is booked in 1 hour steps, up to 3 hours.');
  if (dateOk && roomSchedule.at(b.date, start) <= new Date()) errors.push('That start time has already passed.');
  return errors;
}

/* GET /bookings/mine : your upcoming bookings, nobody else's */
router.get('/mine', requireLogin, async function(req, res, next) {
  try {
    var bookings = await Booking.find({
      userId: req.user._id,
      date: { $gte: schedule.todayString() }
    });
    bookings.sort(byDateThenStart);
    res.render('bookings/mine', { title: 'My bookings', bookings: bookings });
  } catch (err) {
    next(err);
  }
});

/* GET /bookings/:id/edit : the edit form, only if the booking is yours */
router.get('/:id/edit', requireLogin, async function(req, res, next) {
  try {
    var booking = await findOwnBooking(req);
    if (!booking) return next(); // not yours or doesn't exist, so 404
    res.render('bookings/edit', { title: 'Edit booking', booking: Booking.display(booking), errors: [] });
  } catch (err) {
    next(err);
  }
});

/* POST /bookings/:id/edit : checks the new date, times and description, then saves */
router.post('/:id/edit', requireLogin, async function(req, res, next) {
  try {
    var booking = await findOwnBooking(req);
    if (!booking) return next(); // not yours or doesn't exist, so 404

    var title = String(req.body.title || '').trim();
    var current = booking.toObject();

    // you can only change the date, times and description. who owns it, the type and the
    // room or item always come from the saved booking, so editing the form html can't change them
    var input = Object.assign({}, current, {
      userId: String(current.userId),
      date: String(req.body.date || ''),
      startTime: String(req.body.startTime || ''),
      endTime: String(req.body.endTime || ''),
      title: title
    });
    if (input.bookingType === 'equipment') input.studentName = title || input.studentName;

    var errors = [];
    var updated = null;
    if (!title || title.length > 40) errors.push('Enter a description of 1 to 40 characters.');
    try {
      updated = validateBooking(input);
    } catch (e) {
      if (e.status !== 400) throw e;
      errors.push(e.message);
    }
    if (updated && !errors.length) errors = errors.concat(checkBookingRules(updated));

    if (!errors.length) {
      // make sure the new time doesn't clash with another booking. $ne skips ts booking itself
      var clashQuery = Object.assign(overlapQuery(updated), { _id: { $ne: booking._id } });
      if (await BookingModel.findOne(clashQuery)) {
        errors.push('This resource is already booked during that time.');
      }
    }

    if (errors.length) {
      res.status(400);
      var shown = Object.assign(Booking.display(booking), {
        date: input.date, startTime: input.startTime, endTime: input.endTime, title: title
      });
      return res.render('bookings/edit', { title: 'Edit booking', booking: shown, errors: errors });
    }

    booking.date = updated.date;
    booking.startTime = updated.startTime;
    booking.endTime = updated.endTime;
    booking.title = updated.title;
    if (booking.bookingType === 'equipment') booking.studentName = updated.studentName;
    await booking.save();

    res.redirect('/bookings/mine');
  } catch (err) {
    next(err);
  }
});

/* POST /bookings/:id/delete : cancels a booking, only if it's yours */
router.post('/:id/delete', requireLogin, async function(req, res, next) {
  try {
    if (!isObjectId(req.params.id)) return next();
    if (mongoose.connection.readyState !== 1) throw dbOffline();
    // userId is in the filter, so ts can only ever delete your own booking
    var result = await BookingModel.deleteOne({ _id: req.params.id, userId: req.user._id });
    if (result.deletedCount === 0) return next(); // not yours or doesn't exist, so 404
    res.redirect('/bookings/mine');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
