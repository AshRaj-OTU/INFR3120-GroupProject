// Import packages for authentication and session management
var session = require('express-session');
var MongoStore = require('connect-mongo').MongoStore;
var passport = require('./config/passport');
var express = require('express');
var path = require('path');
var logger = require('morgan');
var createError = require('http-errors');
var mongoose = require('mongoose');

var indexRouter = require('./routes/index');
var apiRouter = require('./routes/api');
var schedule = require('./lib/schedule');

var app = express();

// Application settings
app.locals.siteName = 'Campus Booking';
app.locals.formatDate = schedule.formatDate;
app.locals.formatTime = schedule.formatMinutes;

// Production configuration for Render
var isProduction = process.env.NODE_ENV === 'production';

if (isProduction) {
  app.set('trust proxy', 1);
}

// Check session secret
if (!process.env.SESSION_SECRET) {
  throw new Error(
    'SESSION_SECRET is missing. Add it to your environment variables.'
  );
}

// Check database connection
app.use(function(req, res, next) {
  res.locals.databaseConnected =
    mongoose.connection.readyState === 1;

  next();
});

// View engine configuration
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

// Middleware
app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Configure login sessions
var sessionOptions = {
  // Use the secret from the environment variables to sign session cookies
  secret: process.env.SESSION_SECRET,

  // Prevent saving sessions when no changes have been made
  resave: false,

  // Prevent saving empty sessions
  saveUninitialized: false,

  cookie: {
    // Prevent JavaScript from accessing the session cookie
    httpOnly: true,

    // Require HTTPS for session cookies in production
    secure: isProduction,

    // Restrict cookies on cross-site requests
    sameSite: 'lax',

    // Set the session cookie to expire after 24 hours
    maxAge: 24 * 60 * 60 * 1000
  }
};

// Store user sessions in MongoDB if a connection string is available
if (process.env.MONGODB_URI) {
  sessionOptions.store = MongoStore.create({
    mongoUrl: process.env.MONGODB_URI
  });
}

// Enable session management in Express
app.use(session(sessionOptions));

// Initialize Passport
app.use(passport.initialize());

// Allow Passport to maintain user authentication across requests
app.use(passport.session());

// Make logged-in user available to EJS pages
app.use(function(req, res, next) {
  // Set user to null if nobody is logged in
  res.locals.user = req.user || null;
  next();
});

// Static files
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  '/bootstrap',
  express.static(
    path.join(__dirname, 'node_modules/bootstrap')
  )
);

app.use(
  '/fontawesome',
  express.static(
    path.join(
      __dirname,
      'node_modules/@fortawesome/fontawesome-free'
    )
  )
);

// Health check for Render
app.get('/health', function(req, res) {
  var connected = mongoose.connection.readyState === 1;

  res.status(200).json({
    database: connected ? 'connected' : 'disconnected',
    mode: connected ? 'live' : 'preview'
  });
});

// Connect the registration, login and logout routes to the application
app.use('/', require('./routes/auth'));

// Homepage routes
app.use('/', indexRouter);

// Development routes
if (
  process.env.ENABLE_DEMO === 'true' &&
  !isProduction
) {
  app.use('/api/bookings', apiRouter);
  app.use('/demo', require('./routes/demo'));
}

// Booking routes
app.use('/rooms', require('./routes/rooms'));
app.use('/equipment', require('./routes/equipment'));
app.use('/bookings', require('./routes/bookings'));

// Handle 404 errors
app.use(function(req, res, next) {
  next(createError(404));
});

// Error handler
app.use(function(err, req, res, next) {
  var status = err.status || 500;

  console.error(err);

  res.status(status);

  res.render('error', {
    title: 'Error',
    message: status >= 500
      ? 'Something went wrong.'
      : err.message
  });
});

module.exports = app;