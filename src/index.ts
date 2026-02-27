import express from 'express';
import dotenv from 'dotenv';
import { Database } from './infrastructure/database.js';
import { EventStore } from './infrastructure/event-store.js';
import { BankAccountRepository } from './infrastructure/repository.js';
import { Projector } from './infrastructure/projector.js';
import { CommandHandler } from './application/commands.js';
import { QueryHandler } from './application/queries.js';
import { createRouter } from './api/routes.js';

// Load environment variables
dotenv.config();

const API_PORT = process.env.API_PORT || 8080;
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://bankuser:bankpass@localhost:5432/bank_db';

async function main() {
  const app = express();

  // Middleware
  app.use(express.json());

  // Initialize database
  const db = new Database(DATABASE_URL);

  // Check database connection
  try {
    await db.query('SELECT NOW()');
    console.log('✓ Database connected');
  } catch (error) {
    console.error('✗ Database connection failed:', error);
    process.exit(1);
  }

  // Initialize repositories and handlers
  const eventStore = new EventStore(db);
  const repository = new BankAccountRepository(eventStore);
  const projector = new Projector(db);
  const commandHandler = new CommandHandler(repository, projector);
  const queryHandler = new QueryHandler(db, eventStore);

  // Create and use router
  const router = createRouter(commandHandler, queryHandler, projector);
  app.use('/api', router);

  // Error handling middleware
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Error:', err);
    res.status(500).json({ 
      error: 'Internal server error',
      message: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  });

  // Start server
  const server = app.listen(API_PORT, () => {
    console.log(`✓ Server listening on port ${API_PORT}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    console.log('SIGTERM received, shutting down gracefully');
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  });

  process.on('SIGINT', async () => {
    console.log('SIGINT received, shutting down gracefully');
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  });
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
