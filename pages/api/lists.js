export { default } from '../../handlers/lists.js';
// The handler reads the request itself, so that its own size limit applies.
export const config = { api: { bodyParser: false } };
