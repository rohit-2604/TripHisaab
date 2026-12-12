// Loads .env for development and tests, or .env.production when NODE_ENV=production.
import dotenv from 'dotenv';

const file = process.env.NODE_ENV === 'production' ? '.env.production' : '.env';
dotenv.config({ path: file, quiet: true });
