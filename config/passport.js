var passport = require('passport');
var LocalStrategy = require('passport-local').Strategy;
var bcrypt = require('bcrypt');
var User = require('../models/user');

passport.use(new LocalStrategy({
  usernameField: 'email'
}, async function(email, password, done) {
  try {
    var user = await User.findOne({
      email: email.trim().toLowerCase()
    });

    if (!user) {
      return done(null, false);
    }

    var match = await bcrypt.compare(password, user.password);

    if (!match) {
      return done(null, false);
    }

    return done(null, user);
  } catch (err) {
    return done(err);
  }
}));

passport.serializeUser(function(user, done) {
  done(null, user.id);
});

passport.deserializeUser(async function(id, done) {
  try {
    var user = await User.findById(id).select('-password');
    done(null, user);
  } catch (err) {
    done(err);
  }
});

module.exports = passport;