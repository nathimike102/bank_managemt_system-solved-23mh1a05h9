import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import { Database } from '../src/infrastructure/database.js';
import { EventStore } from '../src/infrastructure/event-store.js';
import { BankAccountRepository } from '../src/infrastructure/repository.js';
import { Projector } from '../src/infrastructure/projector.js';
import { CommandHandler } from '../src/application/commands.js';
import { QueryHandler } from '../src/application/queries.js';
import { createRouter } from '../src/api/routes.js';

dotenv.config();

const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://bankuser:bankpass@localhost:5432/bank_db';

let db: Database | null = null;
let app: express.Application | null = null;

async function initializeApp() {
  if (app) return app;

  const newApp = express();
  newApp.use(express.json());

  // Initialize database
  db = new Database(DATABASE_URL);
  
  try {
    await db.query('SELECT NOW()');
    console.log('✓ Database connected');
  } catch (error) {
    console.error('✗ Database connection failed:', error);
    throw error;
  }

  // Initialize repositories and handlers
  const eventStore = new EventStore(db);
  const repository = new BankAccountRepository(eventStore);
  const projector = new Projector(db);
  const commandHandler = new CommandHandler(repository, projector);
  const queryHandler = new QueryHandler(db, eventStore);

  // Create and use router
  const router = createRouter(commandHandler, queryHandler, projector);
  newApp.use('/api', router);

  // Error handling middleware
  newApp.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Error:', err);
    res.status(500).json({ 
      error: 'Internal server error',
      message: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  });

  app = newApp;
  return app;
}

export default async (req: Request, res: Response) => {
  if (!app) {
    await initializeApp();
  }
  
  return app!(req, res);
};
