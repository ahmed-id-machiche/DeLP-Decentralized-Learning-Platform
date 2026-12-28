export const integrityAbi = [
  'function record(uint256 courseId, bytes32 attempt, bytes32 digest)',
  'function commitments(address student, uint256 courseId, bytes32 attempt) view returns (bytes32)',
  'function courses() view returns (address)'
]

// Fixed field order shared by the browser and grader. Only the digest and
// public identifiers leave the browser for the chain. The salt stays off-chain.
export function proofText(p) {
  if (!p || ![p.student,p.registry].every(x=>typeof x==='string' && /^0x[0-9a-f]{40}$/i.test(x)) ||
      ![p.attempt,p.salt,p.version].every(x=>typeof x==='string' && /^0x[0-9a-f]{64}$/.test(x)) ||
      !Number.isSafeInteger(p.courseId) || p.courseId<0 ||
      !Array.isArray(p.answers) || !p.answers.length || p.answers.length>20 ||
      !p.answers.every(x=>[0,1,2].includes(x))) throw Error('Invalid quiz receipt.')
  return JSON.stringify(['DeLP quiz v1',31337,p.registry.toLowerCase(),p.student.toLowerCase(),
    p.courseId,p.version,p.attempt,p.salt,p.answers])
}

export async function matches(registry, proof, hash) {
  const expected = hash(proofText(proof))
  const stored = await registry.commitments(proof.student,proof.courseId,proof.attempt)
  return stored === expected
}
