import { MongoClient } from 'mongodb';
import { createApp, ensureIndexes } from './app.js';

const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017';
const MONGO_DB = process.env.MONGO_DB || 'design_notes';
const PORT = Number(process.env.PORT) || 4000;

const client = new MongoClient(MONGO_URL);
await client.connect();
const db = client.db(MONGO_DB);
await ensureIndexes(db);

const server = createApp(db).listen(PORT, () => console.log(`design-notes API on :${PORT} (db: ${MONGO_DB})`));

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => client.close().then(() => process.exit(0))));
}
