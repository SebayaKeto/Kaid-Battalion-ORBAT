/// <reference path="../pb_data/types.d.ts" />

// Every request passes through here first: the visitor's real address, the page
// headers, the admin lock, and the IP check on signed-in staff (lib/gate.js).
// Each step keeps a script engine busy until the whole request is answered, so
// add checks to lib/gate.js instead of adding another routerUse.

// before everything else, including the sign-in rate limit, so a visitor can't
// pretend to be at another IP address
routerUse(new Middleware((e) => {
  require(`${__hooks}/lib/gate.js`).arrive(e);
  return e.next();
}, -100000, "orbatArrive"));

routerUse((e) => {
  const gate = require(`${__hooks}/lib/gate.js`);
  gate.check(e);
  return gate.isLive(e) ? gate.live(e) : e.next();
});
