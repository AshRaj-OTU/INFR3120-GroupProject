// Import packages and the User model for authentication
var passport = require('passport');
var LocalStrategy = require('passport-local').Strategy;
var bcrypt = require('bcrypt');
var User = require('../models/user');

// Configure Passport to use email and password for login
passport.use(new LocalStrategy({
  usernameField: 'email'
}, async function(email, password, done) {
  try {
    // Search MongoDB for a user with the entered email
    var user = await User.findOne({
      email: email.trim().toLowerCase()
    });

    // Reject the login if the user does not exist
    if (!user) {
      return done(null, false);
    }

    // Compare the entered password with the stored hashed password
    var match = await bcrypt.compare(password, user.password);

    // Reject the login if the password does not match
    if (!match) {
      return done(null, false);
    }

    // Authenticate the user if the credentials are correct
    return done(null, user);
  } catch (err) {
    return done(err);
  }
}));

// Store the user's ID in the login session
passport.serializeUser(function(user, done) {
  done(null, user.id);
});

// Retrieve the user's information from MongoDB using their ID
passport.deserializeUser(async function(id, done) {
  try {
    // Retrieve the user without including their password
    var user = await User.findById(id).select('-password');
    done(null, user);
  } catch (err) {
    done(err);
  }
});

// Export the Passport configuration for use in app.js
module.exports = passport;