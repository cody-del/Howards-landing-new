import {createConsultationHandler} from '../../consultation-http.mjs';

export default createConsultationHandler();
// Netlify counts these per visitor across every instance and answers 429 above the limit.
// The in-memory limit in the handler only sees the instance it runs on.
export const config = {path: '/api/consultation', rateLimit: {windowLimit: 10, windowSize: 180, aggregateBy: ['ip', 'domain']}};
