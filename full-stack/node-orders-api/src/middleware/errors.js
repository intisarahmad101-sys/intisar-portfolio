const { ZodError } = require("zod");

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Express 5 forwards rejected promises from async handlers here.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return res.status(422).json({ error: "Some fields need fixing.", issues });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
  if (err.name === "CastError") return res.status(404).json({ error: "Not found." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body is not valid JSON." });
  console.error(err);
  return res.status(500).json({ error: "Something went wrong on our side. Please try again." });
}

module.exports = { HttpError, errorHandler };
