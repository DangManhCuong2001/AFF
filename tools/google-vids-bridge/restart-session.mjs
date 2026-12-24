import {execFileSync} from 'node:child_process'
import {createBridge} from './server.mjs'

const base = 'http://127.0.0.1:4317'
const landing = await fetch(base)
const cookie = landing.headers.get('set-cookie')?.split(';')[0]
const pairing = await fetch(`${base}/pairing`, {headers: {Cookie: cookie || ''}}).then(response => response.json())
if (!/^[a-f0-9]{64}$/.test(pairing.token || '')) throw new Error('LOCAL_PAIRING_REQUIRED')
const pids = execFileSync('lsof', ['-t', '-iTCP:4317', '-sTCP:LISTEN'], {encoding: 'utf8'}).trim().split(/\s+/).filter(Boolean).map(Number)
if (pids.length !== 1 || !Number.isInteger(pids[0])) throw new Error('BRIDGE_PROCESS_AMBIGUOUS')
process.kill(pids[0], 'SIGTERM')
for (let attempt = 0; attempt < 30; attempt++) {
  await new Promise(resolve => setTimeout(resolve, 100))
  try { execFileSync('lsof', ['-t', '-iTCP:4317', '-sTCP:LISTEN'], {stdio: 'ignore'}) } catch { break }
}
const {server} = createBridge({sessionToken: pairing.token, maxJobs: 3})
server.listen(4317, '127.0.0.1', () => console.log('Google Vids bridge restarted with the existing local pairing and 3 jobs.'))
