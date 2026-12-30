import 'dotenv/config';
import mongoose from 'mongoose';
import { seedPreloadedBasCasMasters } from '../src/services/basCasRegistry.service.js';

const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!uri) {
  console.error('Missing MONGODB_URI / MONGO_URI in environment.');
  process.exit(1);
}

await mongoose.connect(uri);
try {
  const result = await seedPreloadedBasCasMasters();
  console.log('Preloaded BAS & CAS Masters complete:', result);
} finally {
  await mongoose.disconnect();
}
