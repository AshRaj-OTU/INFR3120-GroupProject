// ts file is only for testing my pages locally before A and C's routes are done.
// app.js only loads it when ENABLE_DEMO=true and it's not production, so it never runs on render
var express = require('express');
var router = express.Router();

// add ?loggedin=1 to any preview url to see the logged in nav
router.use(function (req, res, next) {
  if (req.query.loggedin === '1') res.locals.user = { name: 'testuser' };
  next();
});

// fake bookings with the same fields lib/readBookings.js gives back,
// so the pages act the same as they will with real data.
var fakeBookings = [
  { _id: '000000000000000000000001', kind: 'room', resourceName: 'Room 101',
    labName: 'Lab', date: '2026-12-08', start: 600, end: 720,
    startTime: '10:00', endTime: '12:00', title: 'INFR3120 study group' },
  { _id: '000000000000000000000002', kind: 'equipment', resourceName: 'Cisco Pod 4',
    labName: 'Networking Lab', date: '2026-12-09', start: 840, end: 960,
    startTime: '14:00', endTime: '16:00', title: 'EIGRP lab practice' }
];

// login page with no errors
router.get('/login', function (req, res) {
  res.render('login', { title: 'Log in', errors: [] });
});

// login page after a failed login. the email should stay filled in
router.get('/login-error', function (req, res) {
  res.render('login', { title: 'Log in', errors: ['Invalid email or password.'], values: { email: 'avi@example.com' } });
});

// register page with no errors
router.get('/register', function (req, res) {
  res.render('register', { title: 'Register', errors: [] });
});

// register page when the email is taken. name and email stay filled in
router.get('/register-error', function (req, res) {
  res.render('register', { title: 'Register', errors: ['Email is already registered.'],
    values: { name: 'avi', email: 'avi@example.com' } });
});

// you have to be logged in to see these pages for real, so ts always sets the fake user
router.get('/mine', function (req, res) {
  res.locals.user = { name: 'testuser' };
  res.render('bookings/my-bookings', { title: 'My bookings', bookings: fakeBookings, bookingToken: 'preview' });
});

// my bookings with nothing booked, to test the empty message
router.get('/mine-empty', function (req, res) {
  res.locals.user = { name: 'testuser' };
  res.render('bookings/my-bookings', { title: 'My bookings', bookings: [], bookingToken: 'preview' });
});

// edit page filled in with the first fake booking
router.get('/edit', function (req, res) {
  res.locals.user = { name: 'testuser' };
  res.render('bookings/edit', { title: 'Edit booking', booking: fakeBookings[0], errors: [], bookingToken: 'preview' });
});

// edit page showing the error you'd get if the new time clashes with another booking
router.get('/edit-error', function (req, res) {
  res.locals.user = { name: 'testuser' };
  res.render('bookings/edit', { title: 'Edit booking', booking: fakeBookings[0], bookingToken: 'preview',
    errors: ['This resource is already booked during that time.'] });
});

module.exports = router;