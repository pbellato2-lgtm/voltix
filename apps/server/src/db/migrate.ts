import { openDatabase } from './database.js';
import { config } from '../config.js';
import { ensureLocalProfile } from '../profile.js';

const db = openDatabase(config.dbPath);
ensureLocalProfile(db);
db.close();
console.log(`Migrações aplicadas em ${config.dbPath}. Perfil local pronto.`);
