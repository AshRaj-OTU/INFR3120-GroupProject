// Check if the user is logged in
function requireLogin(req, res, next) {
  if (req.isAuthenticated()) {
    return next();
  }

  res.redirect('/login');
}

module.exports = requireLogin;