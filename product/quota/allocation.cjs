'use strict';
// Compute whole-packet budgets. The total limit is shared by both directions.
function allocate(limitBytes, packetBytes, downWeight, upWeight) {
  for (const n of [limitBytes,packetBytes,downWeight,upWeight]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new TypeError('Expected non-negative safe integers');
  }
  if (!packetBytes || !downWeight || !upWeight) throw new RangeError('Packet size and weights must be positive');
  const limit=BigInt(limitBytes), size=BigInt(packetBytes), weights=[BigInt(downWeight),BigInt(upWeight)];
  const sum=weights[0]+weights[1], packets=limit/size;
  const allocation=weights.map(w=>packets*w/sum);
  const remaining=packets-allocation[0]-allocation[1];
  if (remaining) {
    const remainder=weights.map(w=>packets*w%sum);
    allocation[remainder[0]>=remainder[1]?0:1]+=remaining;
  }
  const convert=n=>Number(n);
  return Object.freeze({limitBytes,packetBytes,downPackets:convert(allocation[0]),upPackets:convert(allocation[1]),
    downBytes:convert(allocation[0]*size),upBytes:convert(allocation[1]*size),unusedBytes:convert(limit%size),applied:false});
}
module.exports={allocate};