import { guardNodeRequest } from '../lib/clerk-gate.js';
import { createListsHandler } from '../lib/lists/http.mjs';

export default createListsHandler({ guard: guardNodeRequest });
