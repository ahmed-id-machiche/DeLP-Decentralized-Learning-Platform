const http = require('node:http')
const fs = require('node:fs')
const { quizHandler } = require('./quiz-server')
const { Contract, JsonRpcProvider, Wallet } = require('../DeLP/node_modules/ethers')
const { contractAddress, abi } = require('./constants.js')
const provider = new JsonRpcProvider('http://127.0.0.1:8545', 31337, {staticNetwork:true})
const { integrityAbi } = require('./main/integrity.js')
const config = __dirname + '/../DeLP/.cache/quiz-integrity.json'
const registry = fs.existsSync(config) ?
  new Contract(JSON.parse(fs.readFileSync(config)).address, integrityAbi, provider) : null
require('../DeLP/node_modules/dotenv').config({path:__dirname + '/../DeLP/.env'})
const signerKey = process.env.QUIZ_SIGNER_PRIVATE_KEY
if (!signerKey) console.warn('QUIZ_SIGNER_PRIVATE_KEY is missing in DeLP/.env. Passed quizzes cannot be recorded on-chain.')
const quiz = quizHandler(new Contract(contractAddress, abi, provider), registry, signerKey ? new Wallet(signerKey) : null)
const files = new Map([
  ['/main/main.html', 'text/html'],
  ['/main/studio.js', 'text/javascript'],
  ['/main/rewards.js', 'text/javascript'],
  ['/main/certificate.js', 'text/javascript'],
  ['/main/qrcode.mjs', 'text/javascript'],
  ['/main/main.js', 'text/javascript'],
  ['/main/quiz.js', 'text/javascript'],
  ['/main/integrity.js', 'text/javascript'],
  ['/styles.css', 'text/css'],
  ['/constants.js', 'text/javascript'],
  ['/delt_constants.js', 'text/javascript'],
  ['/ethers-5.6.esm.min.js', 'text/javascript']
])
http.createServer((req, res) => {
  const path = req.url.split('?')[0]
  if (path === '/quiz') return quiz(req, res)
  if (path === '/') return res.writeHead(302, { Location: '/main/main.html' }).end()
  if (!files.has(path)) return res.writeHead(404).end()
  fs.readFile(__dirname + path, (error, data) => {
    if (error) return res.writeHead(500).end()
    res.writeHead(200, { 'Content-Type': files.get(path) + '; charset=utf-8' }).end(data)
  })
}).listen(8080, '127.0.0.1', () => console.log('Frontend running at http://127.0.0.1:8080'))
