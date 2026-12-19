import { createHermesHandler } from '../../../lib/hermes-proxy.js';
import { guardNodeRequest } from '../../../lib/clerk-gate.js';

export default createHermesHandler({ authorize: guardNodeRequest });
