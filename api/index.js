const { handleApiRequest } = require("../lib/api-router");

module.exports = async function handler(req, res) {
  return handleApiRequest(req, res);
};
