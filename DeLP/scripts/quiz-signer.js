const path = require('node:path')
const {Wallet} = require('ethers')
require('dotenv').config({path:path.join(__dirname,'../.env')})

// Public address of the grading server key. The key itself is never logged.
module.exports = function quizSignerAddress() {
  const key = process.env.QUIZ_SIGNER_PRIVATE_KEY
  if (!key) throw Error('Set QUIZ_SIGNER_PRIVATE_KEY in DeLP/.env first. See DeLP/.env.example.')
  try { return new Wallet(key).address }
  catch { throw Error('QUIZ_SIGNER_PRIVATE_KEY in DeLP/.env is not a valid private key.') }
}
